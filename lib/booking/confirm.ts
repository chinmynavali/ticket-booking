/**
 * CORE BOOKING ENGINE — BOOKING CONFIRMATION
 *
 * CONCURRENCY STRATEGY:
 * ─────────────────────
 * Even though the client "knows" about a hold, we NEVER trust client state for
 * a state transition that touches money/inventory. Confirmation re-validates:
 *
 * 1. The hold exists and belongs to the requesting user.
 * 2. The hold is still ACTIVE (not EXPIRED, CONSUMED, or RELEASED).
 * 3. The hold has not expired by time check (defense in depth — expiry job may
 *    not have run yet, but expiresAt is the authoritative cutoff).
 * 4. The ShowSeat is still HELD (not re-booked through a race we missed).
 *
 * All of the above checks happen INSIDE a serializable transaction with row
 * locks on both the SeatHold and ShowSeat rows, so two concurrent confirmation
 * attempts on the same hold cannot both succeed.
 *
 * QR Code:
 * ─────────────────
 * Generated from the booking reference (not the internal ID) using the `qrcode`
 * library. The QR encodes a URL that the ticket scanner can verify.
 *
 * Email:
 * ─────────────────
 * Sent AFTER the transaction commits. Email failure is caught, logged, and
 * recorded in EmailLog with status=FAILED — it does NOT roll back the booking.
 * The customer can always see their ticket in-app.
 */

import { prisma } from '@/lib/prisma'
import { logger } from '@/lib/logger'
import { AppError } from '@/lib/errors'
import { generateQRCode } from '@/lib/qr'
import { sendBookingConfirmation } from '@/lib/email'
import { emitSeatUpdate } from '@/lib/socket-emitter'
import { triggerWaitlistCheck } from '@/lib/waitlist/assign'
import type { Booking } from '@prisma/client'

export interface ConfirmBookingInput {
  userId: string
  holdIds: string[]
  requestId?: string
}

export interface ConfirmBookingResult {
  booking: Booking
  qrCode: string
}

/**
 * Confirm a booking from one or more active seat holds.
 * All holds must belong to the same user and the same event.
 * Returns the confirmed booking with QR code.
 */
export async function confirmBooking(input: ConfirmBookingInput): Promise<ConfirmBookingResult> {
  const { userId, holdIds, requestId } = input

  logger.info('booking.confirm.start', {
    requestId,
    userId,
    holdId: holdIds.join(','),
    action: 'booking.confirm',
  })

  if (holdIds.length === 0) throw new AppError('No holds provided', 400)
  if (holdIds.length > 10) throw new AppError('Cannot confirm more than 10 seats at once', 400)

  const now = new Date()

  const { booking, showSeatIds } = await prisma.$transaction(
    async (tx) => {
      // ── STEP 1: Lock SeatHold rows ──────────────────────────────────────
      const holds = await tx.$queryRaw<Array<{
        id: string
        userId: string
        showSeatId: string
        status: string
        expiresAt: Date
      }>>`
        SELECT id, user_id AS "userId", show_seat_id AS "showSeatId", status, expires_at AS "expiresAt"
        FROM seat_holds
        WHERE id = ANY(${holdIds}::text[])
        FOR UPDATE
      `

      if (holds.length !== holdIds.length) {
        throw new AppError('One or more holds not found', 404)
      }

      // ── STEP 2: Validate each hold ──────────────────────────────────────
      for (const hold of holds) {
        if (hold.userId !== userId) {
          throw new AppError('You do not own all of these holds', 403)
        }
        if (hold.status !== 'ACTIVE') {
          throw new AppError(`Hold ${hold.id} is no longer active`, 409)
        }
        // Defense in depth: check expiresAt even if expiry job hasn't run
        if (hold.expiresAt < now) {
          logger.warn('booking.confirm.hold_expired', {
            requestId,
            userId,
            holdId: hold.id,
            action: 'booking.confirm',
          })
          throw new AppError(
            'Your seat hold has expired. Please start over and select your seats again.',
            410
          )
        }
      }

      const showSeatIds = holds.map((h) => h.showSeatId)

      // ── STEP 3: Lock ShowSeat rows + validate still HELD ────────────────
      const showSeats = await tx.$queryRaw<Array<{
        id: string
        eventId: string
        status: string
        seatId: string
        categoryId: string
        price: string
      }>>`
        SELECT ss.id, ss.event_id AS "eventId", ss.status, ss.seat_id AS "seatId",
               s.category_id AS "categoryId",
               COALESCE(esc.price, 0) AS price
        FROM show_seats ss
        JOIN seats s ON s.id = ss.seat_id
        LEFT JOIN event_seat_categories esc ON esc.event_id = ss.event_id AND esc.category_id = s.category_id
        WHERE ss.id = ANY(${showSeatIds}::text[])
        FOR UPDATE
      `

      const notHeld = showSeats.filter((s) => s.status !== 'HELD')
      if (notHeld.length > 0) {
        throw new AppError('One or more seats are no longer in a held state', 409)
      }

      // Ensure all seats belong to the same event
      const eventIds = [...new Set(showSeats.map((s) => s.eventId))]
      if (eventIds.length !== 1) {
        throw new AppError('All seats must belong to the same event', 400)
      }
      const eventId = eventIds[0]

      // ── STEP 4: Calculate total amount ──────────────────────────────────
      const totalAmount = showSeats.reduce((sum, s) => sum + parseFloat(s.price), 0)

      // ── STEP 5: Create booking + booking seats ───────────────────────────
      const booking = await tx.booking.create({
        data: {
          userId,
          eventId,
          status: 'CONFIRMED',
          totalAmount,
          bookingSeats: {
            create: showSeatIds.map((showSeatId) => ({ showSeatId })),
          },
        },
      })

      // ── STEP 6: Mark seats BOOKED ────────────────────────────────────────
      await tx.showSeat.updateMany({
        where: { id: { in: showSeatIds } },
        data: { status: 'BOOKED' },
      })

      // ── STEP 7: Consume holds ─────────────────────────────────────────────
      await tx.seatHold.updateMany({
        where: { id: { in: holdIds } },
        data: { status: 'CONSUMED' },
      })

      return { booking, showSeatIds }
    },
    {
      isolationLevel: 'Serializable',
      timeout: 15000,
    }
  )

  // ── POST-TRANSACTION: Generate QR + send email ───────────────────────────
  // These happen OUTSIDE the transaction so they don't block the DB lock.
  // Email failure does NOT roll back the booking.

  let qrCode = ''
  try {
    qrCode = await generateQRCode(booking.reference)
    await prisma.booking.update({
      where: { id: booking.id },
      data: { qrCode },
    })
  } catch (qrError) {
    logger.error('booking.confirm.qr_failed', {
      requestId,
      userId,
      bookingId: booking.id,
      action: 'booking.confirm',
      error: String(qrError),
    })
    // QR failure is non-fatal — customer can still view booking
  }

  // Emit realtime seat updates
  for (const showSeatId of showSeatIds) {
    emitSeatUpdate(booking.eventId, { showSeatId, status: 'BOOKED' }).catch(() => {})
  }

  // Send confirmation email (non-blocking, failure is logged not thrown)
  sendBookingConfirmation({
    userId,
    bookingId: booking.id,
    reference: booking.reference,
    qrCode,
    requestId,
  }).catch((emailError) => {
    logger.error('booking.confirm.email_failed', {
      requestId,
      userId,
      bookingId: booking.id,
      action: 'booking.confirm',
      error: String(emailError),
    })
  })

  logger.info('booking.confirm.success', {
    requestId,
    userId,
    bookingId: booking.id,
    showSeatId: showSeatIds,
    action: 'booking.confirm',
  })

  return { booking, qrCode }
}
