/**
 * POST /api/bookings/:id/cancel — Cancel a booking
 *
 * Releasing these seats triggers the waitlist check for each seat category.
 */

import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireCustomer } from '@/lib/rbac'
import { errorResponse, AppError } from '@/lib/errors'
import { logger } from '@/lib/logger'
import { emitSeatUpdate } from '@/lib/socket-emitter'
import { triggerWaitlistCheck } from '@/lib/waitlist/assign'

interface RouteParams {
  params: Promise<{ id: string }>
}

const cancelBookingSchema = z.object({
  reason: z.string().optional(),
})

export async function POST(request: Request, { params }: RouteParams) {
  try {
    const { id } = await params
    const user = await requireCustomer()
    
    const body = await request.json().catch(() => ({}))
    const parsed = cancelBookingSchema.safeParse(body)
    const reason = parsed.success ? parsed.data.reason : undefined

    const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()

    logger.info('booking.cancel.start', {
      requestId,
      userId: user.id,
      bookingId: id,
      action: 'booking.cancel',
    })

    const { booking, showSeatIds } = await prisma.$transaction(
      async (tx) => {
        const booking = await tx.booking.findUnique({
          where: { id },
          include: {
            bookingSeats: {
              include: { showSeat: { include: { seat: true } } },
            },
          },
        })

        if (!booking) throw new AppError('Booking not found', 404)
        if (booking.userId !== user.id) throw new AppError('You cannot cancel this booking', 403)
        if (booking.status !== 'CONFIRMED') throw new AppError('Booking is not confirmed', 400)

        const showSeatIds = booking.bookingSeats.map((bs) => bs.showSeatId)

        // Lock the seats
        await tx.$queryRaw`SELECT id FROM show_seats WHERE id = ANY(${showSeatIds}::text[]) FOR UPDATE`

        // Update booking status
        await tx.booking.update({
          where: { id },
          data: { status: 'CANCELLED' },
        })

        // Create cancellation record
        await tx.cancellation.create({
          data: {
            bookingId: id,
            reason,
            refundAmount: booking.totalAmount, // Assuming full refund for simplicity
          },
        })

        // Release seats
        await tx.showSeat.updateMany({
          where: { id: { in: showSeatIds } },
          data: { status: 'AVAILABLE' },
        })

        return { booking, showSeatIds }
      },
      { isolationLevel: 'Serializable', timeout: 10000 }
    )

    // Fire non-blocking realtime updates and waitlist checks
    for (const bs of booking.bookingSeats) {
      emitSeatUpdate(booking.eventId, { showSeatId: bs.showSeatId, status: 'AVAILABLE' }).catch(() => {})
      
      triggerWaitlistCheck({
        eventId: booking.eventId,
        categoryId: bs.showSeat.seat.categoryId,
        showSeatId: bs.showSeatId,
        requestId,
      }).catch(() => {})
    }

    logger.info('booking.cancel.success', {
      requestId,
      userId: user.id,
      bookingId: id,
      action: 'booking.cancel',
    })

    return Response.json({ success: true, bookingId: id })
  } catch (error) {
    return errorResponse(error)
  }
}
