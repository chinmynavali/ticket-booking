/**
 * WAITLIST ENGINE — FIFO AUTO-ASSIGNMENT
 *
 * ALGORITHM:
 * ──────────
 * 1. When a seat becomes available (hold expired, booking cancelled), call
 *    triggerWaitlistCheck({ eventId, categoryId, showSeatId }).
 * 2. Inside a serializable transaction with row-level locks:
 *    a. Lock the ShowSeat row to prevent concurrent offers for the same seat.
 *    b. Check the seat is still AVAILABLE (not re-held in a race).
 *    c. Find the oldest WAITING WaitlistEntry for this event+category (FIFO).
 *    d. Lock that entry row.
 *    e. Generate a cryptographically random 32-byte token.
 *    f. Create a WaitlistOffer record.
 *    g. Mark the WaitlistEntry as OFFERED.
 *    h. Mark the ShowSeat as HELD (so no one else can grab it).
 * 3. Send an email with the offer link OUTSIDE the transaction.
 * 4. Email failure is logged but does not roll back the offer.
 *
 * RACE SAFETY:
 * ─────────────
 * The serializable transaction + row locks ensure that two concurrent
 * triggerWaitlistCheck calls for the same seat cannot both succeed in
 * creating an offer. The loser transaction will see status != AVAILABLE
 * on the ShowSeat (or no WAITING entries) and exit cleanly.
 *
 * OFFER EXPIRY → ESCALATION:
 * ──────────────────────────
 * The expiry cron (expireOverdueOffers) marks expired offers as EXPIRED,
 * marks the WaitlistEntry as EXPIRED, releases the seat back to AVAILABLE,
 * and calls triggerWaitlistCheck again to escalate to the next entry.
 */

import crypto from 'crypto'
import { prisma } from '@/lib/prisma'
import { logger } from '@/lib/logger'
import { sendWaitlistOffer, sendBookingConfirmation } from '@/lib/email'
import { emitSeatUpdate } from '@/lib/socket-emitter'
import { generateQRCode } from '@/lib/qr'

const OFFER_TTL_MINUTES = parseInt(process.env.WAITLIST_OFFER_TTL_MINUTES ?? '15', 10)

export interface WaitlistCheckInput {
  eventId: string
  categoryId: string
  showSeatId: string
  requestId?: string
}

/**
 * Check if there is a waiting customer for the given seat's category
 * and create a time-limited offer if so.
 *
 * Idempotent: if the seat is already HELD (for an offer or otherwise),
 * exits without error.
 */
export async function triggerWaitlistCheck(input: WaitlistCheckInput): Promise<void> {
  const { eventId, categoryId, showSeatId, requestId } = input

  logger.info('waitlist.check.start', {
    requestId,
    eventId,
    categoryId,
    showSeatId,
    action: 'waitlist.check',
  })

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        // ── Lock the ShowSeat ────────────────────────────────────────────────
        const [showSeat] = await tx.$queryRaw<Array<{ id: string; status: string }>>`
          SELECT id, status FROM show_seats WHERE id = ${showSeatId} FOR UPDATE
        `

        if (!showSeat || showSeat.status !== 'AVAILABLE') {
          // Seat was re-grabbed by another request — nothing to do
          logger.info('waitlist.check.seat_unavailable', {
            requestId,
            showSeatId,
            seatStatus: showSeat?.status,
            action: 'waitlist.check',
          })
          return null
        }

        // ── Find oldest WAITING entry (FIFO) ────────────────────────────────
        const [entry] = await tx.$queryRaw<Array<{
          id: string
          userId: string
          eventId: string
          categoryId: string
        }>>`
          SELECT id, user_id AS "userId", event_id AS "eventId", category_id AS "categoryId"
          FROM waitlist_entries
          WHERE event_id = ${eventId}
            AND category_id = ${categoryId}
            AND status = 'WAITING'
          ORDER BY created_at ASC
          LIMIT 1
          FOR UPDATE SKIP LOCKED
        `

        if (!entry) {
          logger.info('waitlist.check.no_waiters', {
            requestId,
            eventId,
            categoryId,
            action: 'waitlist.check',
          })
          return null
        }

        // ── Create the offer ─────────────────────────────────────────────────
        const token = crypto.randomBytes(32).toString('hex')
        const expiresAt = new Date(Date.now() + OFFER_TTL_MINUTES * 60 * 1000)

        const offer = await tx.waitlistOffer.create({
          data: {
            waitlistEntryId: entry.id,
            showSeatId,
            token,
            expiresAt,
            status: 'PENDING',
          },
        })

        // ── Update waitlist entry status ────────────────────────────────────
        await tx.waitlistEntry.update({
          where: { id: entry.id },
          data: { status: 'OFFERED' },
        })

        // ── Hold the seat for this offer ────────────────────────────────────
        await tx.showSeat.update({
          where: { id: showSeatId },
          data: { status: 'HELD' },
        })

        // Create a SeatHold for the offered user (tracked consistently)
        await tx.seatHold.create({
          data: {
            userId: entry.userId,
            showSeatId,
            status: 'ACTIVE',
            expiresAt,
          },
        })

        return { offer, entry, expiresAt }
      },
      {
        isolationLevel: 'Serializable',
        timeout: 10000,
      }
    )

    if (!result) return

    const { offer, entry, expiresAt } = result

    // Emit seat held update (non-blocking)
    emitSeatUpdate(eventId, { showSeatId, status: 'HELD' }).catch(() => {})

    // Send offer email (non-blocking, failure is logged)
    sendWaitlistOffer({
      userId: entry.userId,
      offerId: offer.id,
      token: offer.token,
      showSeatId,
      expiresAt,
      requestId,
    }).catch((err) => {
      logger.error('waitlist.offer.email_failed', {
        requestId,
        userId: entry.userId,
        offerId: offer.id,
        action: 'waitlist.check',
        error: String(err),
      })
    })

    logger.info('waitlist.check.offer_created', {
      requestId,
      eventId,
      categoryId,
      showSeatId,
      offerId: offer.id,
      waitlistEntryId: entry.id,
      action: 'waitlist.check',
    })
  } catch (err) {
    logger.error('waitlist.check.error', {
      requestId,
      eventId,
      categoryId,
      showSeatId,
      action: 'waitlist.check',
      error: String(err),
    })
    // Do not re-throw — waitlist trigger is best-effort (caller is expiry job or cancellation)
  }
}

/**
 * Accept a waitlist offer via token.
 * Validates token, checks not expired, confirms booking.
 */
export async function acceptWaitlistOffer(token: string, userId: string): Promise<{ bookingId: string }> {
  const now = new Date()

  const { booking, showSeatId } = await prisma.$transaction(
    async (tx) => {
      // Find and lock the offer
      const [offer] = await tx.$queryRaw<Array<{
        id: string
        waitlistEntryId: string
        showSeatId: string
        status: string
        expiresAt: Date
        entryUserId: string
      }>>`
        SELECT wo.id, wo.waitlist_entry_id AS "waitlistEntryId", wo.show_seat_id AS "showSeatId",
               wo.status, wo.expires_at AS "expiresAt", we.user_id AS "entryUserId"
        FROM waitlist_offers wo
        JOIN waitlist_entries we ON we.id = wo.waitlist_entry_id
        WHERE wo.token = ${token}
        FOR UPDATE
      `

      if (!offer) throw new Error('Offer not found')
      if (offer.status !== 'PENDING') throw new Error('This offer has already been used or expired')
      if (offer.expiresAt < now) throw new Error('This offer has expired')
      if (offer.entryUserId !== userId) throw new Error('This offer does not belong to your account')

      // Validate ShowSeat is still HELD
      const [seat] = await tx.$queryRaw<Array<{ id: string; eventId: string; status: string }>>`
        SELECT id, event_id AS "eventId", status FROM show_seats WHERE id = ${offer.showSeatId} FOR UPDATE
      `
      if (!seat || seat.status !== 'HELD') throw new Error('Seat is no longer available for this offer')

      // Get price
      const [seatInfo] = await tx.$queryRaw<Array<{ categoryId: string; price: string }>>`
        SELECT s.category_id AS "categoryId", COALESCE(esc.price, 0)::text AS price
        FROM seats s
        JOIN show_seats ss ON ss.seat_id = s.id
        LEFT JOIN event_seat_categories esc ON esc.event_id = ss.event_id AND esc.category_id = s.category_id
        WHERE ss.id = ${offer.showSeatId}
      `
      const totalAmount = parseFloat(seatInfo?.price ?? '0')

      // Create booking
      const booking = await tx.booking.create({
        data: {
          userId,
          eventId: seat.eventId,
          status: 'CONFIRMED',
          totalAmount,
          bookingSeats: {
            create: [{ showSeatId: offer.showSeatId }],
          },
        },
      })

      // Mark seat BOOKED
      await tx.showSeat.update({
        where: { id: offer.showSeatId },
        data: { status: 'BOOKED' },
      })

      // Consume the associated hold
      await tx.seatHold.updateMany({
        where: { showSeatId: offer.showSeatId, userId, status: 'ACTIVE' },
        data: { status: 'CONSUMED' },
      })

      // Mark offer ACCEPTED
      await tx.waitlistOffer.update({
        where: { id: offer.id },
        data: { status: 'ACCEPTED' },
      })

      // Mark waitlist entry BOOKED
      await tx.waitlistEntry.update({
        where: { id: offer.waitlistEntryId },
        data: { status: 'BOOKED' },
      })

      return { booking, eventId: seat.eventId, showSeatId: offer.showSeatId }
    },
    { isolationLevel: 'Serializable', timeout: 15000 }
  )

  // Post-transaction: Generate QR code & send email
  let qrCode = ''
  try {
    qrCode = await generateQRCode(booking.reference)
    await prisma.booking.update({
      where: { id: booking.id },
      data: { qrCode },
    })
  } catch (qrErr) {
    logger.error('waitlist.accept.qr_failed', { bookingId: booking.id, error: String(qrErr) })
  }

  // Realtime seat update
  emitSeatUpdate(booking.eventId, { showSeatId, status: 'BOOKED' }).catch(() => {})

  // Send confirmation email
  sendBookingConfirmation({
    userId,
    bookingId: booking.id,
    reference: booking.reference,
    qrCode,
  }).catch((emailErr) => {
    logger.error('waitlist.accept.email_failed', { bookingId: booking.id, error: String(emailErr) })
  })

  return { bookingId: booking.id }
}
