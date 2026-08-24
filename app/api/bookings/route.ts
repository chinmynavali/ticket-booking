/**
 * POST /api/bookings — Confirm a booking from holds
 * GET  /api/bookings — List my bookings
 */

import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireCustomer } from '@/lib/rbac'
import { confirmBooking } from '@/lib/booking/confirm'
import { errorResponse, AppError } from '@/lib/errors'

const confirmBookingSchema = z.object({
  holdIds: z.array(z.string().cuid()).min(1).max(10),
})

export async function POST(request: Request) {
  try {
    const user = await requireCustomer()

    const body = await request.json().catch(() => {
      throw new AppError('Invalid JSON body', 400)
    })

    const parsed = confirmBookingSchema.safeParse(body)
    if (!parsed.success) {
      return Response.json(
        { error: 'Validation failed', details: parsed.error.flatten().fieldErrors },
        { status: 422 }
      )
    }

    const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()

    const { booking, qrCode } = await confirmBooking({
      userId: user.id,
      holdIds: parsed.data.holdIds,
      requestId,
    })

    return Response.json({ booking, qrCode }, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function GET(request: Request) {
  try {
    const user = await requireCustomer()

    const bookings = await prisma.booking.findMany({
      where: { userId: user.id },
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
      orderBy: { createdAt: 'desc' },
    })

    return Response.json({ bookings })
  } catch (error) {
    return errorResponse(error)
  }
}
