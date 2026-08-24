/**
 * GET /api/bookings/:id — Get a single booking
 */

import { prisma } from '@/lib/prisma'
import { requireCustomer } from '@/lib/rbac'
import { errorResponse, AppError } from '@/lib/errors'

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function GET(request: Request, { params }: RouteParams) {
  try {
    const { id } = await params
    const user = await requireCustomer()

    const booking = await prisma.booking.findUnique({
      where: { id },
      include: {
        event: {
          include: { venue: true },
        },
        bookingSeats: {
          include: {
            showSeat: {
              include: {
                seat: {
                  include: { category: true },
                },
              },
            },
          },
        },
      },
    })

    if (!booking) throw new AppError('Booking not found', 404)

    // IDOR Protection: only owner or admin can view
    if (booking.userId !== user.id && user.role !== 'ADMIN') {
      throw new AppError('Booking not found', 404) // Return 404 to avoid leaking existence
    }

    return Response.json({ booking })
  } catch (error) {
    return errorResponse(error)
  }
}
