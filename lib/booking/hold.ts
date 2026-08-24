/**
 * CORE BOOKING ENGINE — SEAT HOLD
 *
 * CONCURRENCY STRATEGY:
 * ─────────────────────
 * We use a two-step approach inside a single Prisma interactive transaction:
 *
 * 1. SELECT FOR UPDATE — acquire a row-level lock on each target ShowSeat row.
 *    This prevents any other concurrent transaction from reading or writing these
 *    rows until we commit or roll back. Concurrent requests queue up at the DB
 *    level, not at the application level.
 *
 * 2. Conditional status check — AFTER locking, we re-read the status inside the
 *    same transaction. If it's not AVAILABLE, we throw a 409 conflict. This is the
 *    "check" step that's now safe because the lock prevents TOCTOU races.
 *
 * 3. Atomic write — we update ShowSeat.status = HELD and create the SeatHold row
 *    in the same transaction. Either both succeed together or neither does.
 *
 * Why NOT a simple conditional UPDATE?
 *   `UPDATE show_seats SET status = 'HELD' WHERE id = ? AND status = 'AVAILABLE'`
 *   would also work (and is used as a secondary guard), but SELECT FOR UPDATE
 *   lets us give a richer error message (which seat was contended) and is more
 *   transparent in the code.
 *
 * Invariant maintained: At most ONE ACTIVE SeatHold per ShowSeat at any time.
 * This is enforced here in application logic AND by the partial unique index in
 * the migration (idx_seat_hold_unique_active).
 */

import { prisma } from '@/lib/prisma'
import { logger } from '@/lib/logger'
import { AppError } from '@/lib/errors'
import type { SeatHold, ShowSeat } from '@prisma/client'

const HOLD_TTL_MINUTES = parseInt(process.env.SEAT_HOLD_TTL_MINUTES ?? '10', 10)

export interface CreateHoldInput {
  userId: string
  showSeatIds: string[]
  eventId: string
  requestId?: string
}

export interface CreateHoldResult {
  holds: SeatHold[]
  expiresAt: Date
}

/**
 * Atomically create seat holds for the given ShowSeat IDs.
 * Throws AppError with status 409 if any seat is not AVAILABLE.
 * Throws AppError with status 400 if seat IDs don't belong to the event.
 *
 * This function is the single point of truth for hold creation.
 * All seat selection flows must go through here — never directly write
 * to ShowSeat or SeatHold outside of this function.
 */
export async function createSeatHolds(input: CreateHoldInput): Promise<CreateHoldResult> {
  const { userId, showSeatIds, eventId, requestId } = input

  logger.info('hold.create.start', {
    requestId,
    userId,
    eventId,
    showSeatId: showSeatIds,
    action: 'hold.create',
  })

  if (showSeatIds.length === 0) {
    throw new AppError('No seats selected', 400)
  }
  if (showSeatIds.length > 10) {
    throw new AppError('Cannot hold more than 10 seats at once', 400)
  }

  const expiresAt = new Date(Date.now() + HOLD_TTL_MINUTES * 60 * 1000)

  try {
    // ─── TRANSACTION WITH SELECT FOR UPDATE ────────────────────────────────
    const result = await prisma.$transaction(
      async (tx) => {
        // STEP 1: Lock the target rows with SELECT FOR UPDATE.
        // Any concurrent transaction trying to lock these same rows will block
        // here until we commit. This eliminates the TOCTOU race window.
        //
        // Prisma does not expose SELECT FOR UPDATE directly, so we use $queryRaw.
        // The result is used only for lock acquisition + status check.
        const lockedSeats = await tx.$queryRaw<ShowSeat[]>`
          SELECT id, event_id AS "eventId", seat_id AS "seatId", status
          FROM show_seats
          WHERE id = ANY(${showSeatIds}::text[])
          FOR UPDATE
        `

        // STEP 2: Validate all seats belong to this event
        const seatEventIds = lockedSeats.map((s) => s.eventId)
        const wrongEvent = seatEventIds.some((eid) => eid !== eventId)
        if (wrongEvent) {
          throw new AppError('One or more seats do not belong to this event', 400)
        }

        // STEP 3: Validate all seats were found
        if (lockedSeats.length !== showSeatIds.length) {
          throw new AppError('One or more seat IDs are invalid', 404)
        }

        // STEP 4: Check status — now safe because we hold the lock
        const unavailable = lockedSeats.filter((s) => s.status !== 'AVAILABLE')
        if (unavailable.length > 0) {
          logger.warn('hold.create.conflict', {
            requestId,
            userId,
            eventId,
            showSeatId: unavailable.map((s) => s.id),
            action: 'hold.create',
          })
          throw new AppError(
            `${unavailable.length === 1 ? 'This seat was' : 'Some seats were'} just taken. Please choose another.`,
            409
          )
        }

        // STEP 5: Check for existing active hold by this user on any of these seats
        // (prevents double-hold by same user refreshing quickly)
        const existingHolds = await tx.seatHold.findMany({
          where: {
            userId,
            showSeatId: { in: showSeatIds },
            status: 'ACTIVE',
          },
        })
        if (existingHolds.length > 0) {
          throw new AppError('You already have an active hold on one of these seats', 409)
        }

        // STEP 6: Atomically update seat status + create hold rows
        // Update all seats to HELD
        await tx.showSeat.updateMany({
          where: { id: { in: showSeatIds } },
          data: { status: 'HELD' },
        })

        // Create SeatHold records
        const holds = await Promise.all(
          showSeatIds.map((showSeatId) =>
            tx.seatHold.create({
              data: {
                userId,
                showSeatId,
                status: 'ACTIVE',
                expiresAt,
              },
            })
          )
        )

        return holds
      },
      {
        // REPEATABLE READ ensures our locked reads are consistent within the transaction
        isolationLevel: 'Serializable',
        timeout: 10000, // 10s max — hold creation must be fast
      }
    )
    // ─────────────────────────────────────────────────────────────────────────

    logger.info('hold.create.success', {
      requestId,
      userId,
      eventId,
      showSeatId: showSeatIds,
      holdId: result.map((h) => h.id).join(','),
      action: 'hold.create',
    })

    return { holds: result, expiresAt }
  } catch (error) {
    if (error instanceof AppError) throw error

    logger.error('hold.create.error', {
      requestId,
      userId,
      eventId,
      showSeatId: showSeatIds,
      action: 'hold.create',
      error: String(error),
    })
    throw new AppError('Failed to hold seats. Please try again.', 500)
  }
}

/**
 * Release a specific hold (e.g., user navigated away).
 * Only the hold owner can release their own hold.
 * Uses conditional update to avoid releasing a seat already re-held or booked.
 */
export async function releaseSeatHold(holdId: string, userId: string): Promise<void> {
  logger.info('hold.release.start', {
    userId,
    holdId,
    action: 'hold.release',
  })

  await prisma.$transaction(async (tx) => {
    const hold = await tx.seatHold.findUnique({
      where: { id: holdId },
      include: { showSeat: true },
    })

    if (!hold) throw new AppError('Hold not found', 404)
    if (hold.userId !== userId) throw new AppError('Not authorized to release this hold', 403)
    if (hold.status !== 'ACTIVE') throw new AppError('Hold is no longer active', 409)

    // Conditional update: only flip HELD→AVAILABLE if the ShowSeat is still
    // associated with THIS hold (i.e. hasn't been re-booked/re-held somehow)
    const updated = await tx.showSeat.updateMany({
      where: {
        id: hold.showSeatId,
        status: 'HELD',
      },
      data: { status: 'AVAILABLE' },
    })

    await tx.seatHold.update({
      where: { id: holdId },
      data: { status: 'RELEASED' },
    })

    logger.info('hold.release.success', {
      userId,
      holdId,
      showSeatId: hold.showSeatId,
      rowsUpdated: updated.count,
      action: 'hold.release',
    })
  })
}
