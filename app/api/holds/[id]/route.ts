/**
 * DELETE /api/holds/:id — Release a seat hold early
 */

import { requireCustomer } from '@/lib/rbac'
import { releaseSeatHold } from '@/lib/booking/hold'
import { errorResponse } from '@/lib/errors'
import { prisma } from '@/lib/prisma'
import { emitSeatUpdate } from '@/lib/socket-emitter'
import { triggerWaitlistCheck } from '@/lib/waitlist/assign'

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function DELETE(request: Request, { params }: RouteParams) {
  try {
    const { id } = await params
    const user = await requireCustomer()

    // We need to know which event and seat this was for the socket broadcast and waitlist trigger
    const hold = await prisma.seatHold.findUnique({
      where: { id },
      include: {
        showSeat: {
          include: { seat: true },
        },
      },
    })

    if (hold) {
      await releaseSeatHold(id, user.id)

      // Emit realtime update (non-blocking)
      emitSeatUpdate(hold.showSeat.eventId, {
        showSeatId: hold.showSeatId,
        status: 'AVAILABLE',
      }).catch(() => {})

      // Trigger waitlist check (non-blocking)
      triggerWaitlistCheck({
        eventId: hold.showSeat.eventId,
        categoryId: hold.showSeat.seat.categoryId,
        showSeatId: hold.showSeatId,
      }).catch(() => {})
    }

    return new Response(null, { status: 204 })
  } catch (error) {
    return errorResponse(error)
  }
}
