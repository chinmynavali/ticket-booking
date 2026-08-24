/**
 * Waitlist offer expiry job — Idempotent, cron-triggered
 *
 * For each expired PENDING offer:
 * 1. Mark offer as EXPIRED.
 * 2. Mark the WaitlistEntry as EXPIRED.
 * 3. Release the held ShowSeat back to AVAILABLE (conditional — only if HELD).
 * 4. Expire the associated SeatHold.
 * 5. Trigger waitlist check to escalate to the next waiting customer.
 * 6. Emit realtime seat-available update.
 *
 * Each offer is processed in its own transaction — one failure continues the batch.
 */

import { prisma } from '@/lib/prisma'
import { logger } from '@/lib/logger'
import { triggerWaitlistCheck } from '@/lib/waitlist/assign'
import { emitSeatUpdate } from '@/lib/socket-emitter'

export interface ExpireOffersResult {
  processed: number
  expired: number
  errors: number
}

export async function expireOverdueOffers(): Promise<ExpireOffersResult> {
  const now = new Date()

  logger.info('offer.expire.start', { action: 'offer.expire', cutoffTime: now.toISOString() })

  const expiredOffers = await prisma.waitlistOffer.findMany({
    where: {
      status: 'PENDING',
      expiresAt: { lt: now },
    },
    include: {
      waitlistEntry: true,
      showSeat: {
        include: {
          seat: true,
        },
      },
    },
    take: 50,
  })

  let expired = 0
  let errors = 0

  for (const offer of expiredOffers) {
    try {
      await expireSingleOffer(offer.id, offer.waitlistEntryId, offer.showSeatId)
      expired++

      // Escalate to next waiting customer
      triggerWaitlistCheck({
        eventId: offer.showSeat.eventId,
        categoryId: offer.showSeat.seat.categoryId,
        showSeatId: offer.showSeat.id,
      }).catch((err) => {
        logger.error('offer.expire.escalation_failed', {
          offerId: offer.id,
          showSeatId: offer.showSeatId,
          error: String(err),
        })
      })

      emitSeatUpdate(offer.showSeat.eventId, {
        showSeatId: offer.showSeatId,
        status: 'AVAILABLE',
      }).catch(() => {})
    } catch (err) {
      errors++
      logger.error('offer.expire.single_failed', {
        offerId: offer.id,
        error: String(err),
      })
    }
  }

  logger.info('offer.expire.complete', {
    action: 'offer.expire',
    processed: expiredOffers.length,
    expired,
    errors,
  })

  return { processed: expiredOffers.length, expired, errors }
}

async function expireSingleOffer(
  offerId: string,
  waitlistEntryId: string,
  showSeatId: string
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const offer = await tx.waitlistOffer.findUnique({ where: { id: offerId } })
    if (!offer || offer.status !== 'PENDING') return // Already processed

    await tx.waitlistOffer.update({
      where: { id: offerId },
      data: { status: 'EXPIRED' },
    })

    await tx.waitlistEntry.update({
      where: { id: waitlistEntryId },
      data: { status: 'EXPIRED' },
    })

    // Conditional: only release if still HELD
    await tx.showSeat.updateMany({
      where: { id: showSeatId, status: 'HELD' },
      data: { status: 'AVAILABLE' },
    })

    // Expire the associated hold
    await tx.seatHold.updateMany({
      where: { showSeatId, status: 'ACTIVE' },
      data: { status: 'EXPIRED' },
    })

    logger.info('offer.expire.single_complete', { offerId, waitlistEntryId, showSeatId })
  })
}
