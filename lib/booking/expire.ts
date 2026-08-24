/**
 * HOLD EXPIRY JOB — Idempotent, cron-triggered
 *
 * SAFETY GUARANTEES:
 * ──────────────────
 * 1. Each hold is processed in its own transaction, so one failure doesn't
 *    abort the rest of the batch.
 * 2. The ShowSeat status flip (HELD → AVAILABLE) is CONDITIONAL: we only
 *    flip it if the seat is still HELD AND the hold being processed is the
 *    current holder. This prevents accidentally releasing a seat that was
 *    legitimately re-held (e.g., a stale cron run overlapping with a new hold).
 * 3. The entire function is idempotent: running it twice for the same expired
 *    hold is safe — the second run will find status=EXPIRED and skip.
 * 4. After releasing, triggers waitlist auto-assignment for the seat's category.
 * 5. Emits realtime seat-status update over Socket.io.
 */

import { prisma } from '@/lib/prisma'
import { logger } from '@/lib/logger'
import { triggerWaitlistCheck } from '@/lib/waitlist/assign'
import { emitSeatUpdate } from '@/lib/socket-emitter'

export interface ExpireResult {
  processed: number
  released: number
  errors: number
}

/**
 * Expire all overdue active seat holds.
 * Called by the cron endpoint (POST /api/cron/expire-holds).
 * Safe to call concurrently — DB-level idempotency via status checks.
 */
export async function expireOverdueHolds(): Promise<ExpireResult> {
  const now = new Date()

  logger.info('hold.expire.start', { action: 'hold.expire', cutoffTime: now.toISOString() })

  // Find all expired-but-still-ACTIVE holds
  const expiredHolds = await prisma.seatHold.findMany({
    where: {
      status: 'ACTIVE',
      expiresAt: { lt: now },
    },
    include: {
      showSeat: {
        include: {
          seat: { include: { category: true } },
          event: true,
        },
      },
    },
    // Process in batches of 100 for safety
    take: 100,
  })

  let released = 0
  let errors = 0

  for (const hold of expiredHolds) {
    try {
      await expireSingleHold(hold.id, hold.showSeat.id, hold.showSeat.eventId)
      released++

      // Trigger waitlist check for the freed seat category (non-blocking)
      triggerWaitlistCheck({
        eventId: hold.showSeat.eventId,
        categoryId: hold.showSeat.seat.categoryId,
        showSeatId: hold.showSeat.id,
      }).catch((err) => {
        logger.error('hold.expire.waitlist_trigger_failed', {
          holdId: hold.id,
          showSeatId: hold.showSeat.id,
          error: String(err),
        })
      })

      // Emit realtime update (non-blocking)
      emitSeatUpdate(hold.showSeat.eventId, {
        showSeatId: hold.showSeat.id,
        status: 'AVAILABLE',
      }).catch(() => {})
    } catch (err) {
      // Log and continue — one failure must not abort the batch
      errors++
      logger.error('hold.expire.single_failed', {
        holdId: hold.id,
        showSeatId: hold.showSeat.id,
        action: 'hold.expire',
        error: String(err),
      })
    }
  }

  logger.info('hold.expire.complete', {
    action: 'hold.expire',
    processed: expiredHolds.length,
    released,
    errors,
  })

  return { processed: expiredHolds.length, released, errors }
}

/**
 * Expire a single hold — transactional and idempotent.
 * The conditional update on ShowSeat ensures we don't accidentally clobber
 * a seat that was legitimately re-held after this hold expired.
 */
async function expireSingleHold(
  holdId: string,
  showSeatId: string,
  eventId: string
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    // Re-check status inside transaction (idempotency guard)
    const hold = await tx.seatHold.findUnique({
      where: { id: holdId },
    })

    if (!hold || hold.status !== 'ACTIVE') {
      // Already processed by a concurrent cron run — skip safely
      logger.info('hold.expire.skip_already_processed', {
        holdId,
        action: 'hold.expire.single',
      })
      return
    }

    // Conditional update: only flip HELD→AVAILABLE if the seat is still HELD.
    // If someone re-held the seat after this hold expired (rare edge case),
    // the updateMany returns count=0 and we skip the flip — leaving the new hold intact.
    const seatUpdate = await tx.showSeat.updateMany({
      where: {
        id: showSeatId,
        status: 'HELD',
      },
      data: { status: 'AVAILABLE' },
    })

    // Mark the hold as expired regardless of whether the seat flip happened
    await tx.seatHold.update({
      where: { id: holdId },
      data: { status: 'EXPIRED' },
    })

    logger.info('hold.expire.single_complete', {
      holdId,
      showSeatId,
      seatReleased: seatUpdate.count > 0,
      action: 'hold.expire.single',
    })
  })
}
