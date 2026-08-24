/**
 * GET /api/waitlist/offer/:token — Retrieve waitlist offer details for preview
 */

import { prisma } from '@/lib/prisma'
import { errorResponse, AppError } from '@/lib/errors'

interface RouteParams {
  params: Promise<{ token: string }>
}

export async function GET(_request: Request, { params }: RouteParams) {
  try {
    const { token } = await params

    const offer = await prisma.waitlistOffer.findUnique({
      where: { token },
      include: {
        waitlistEntry: {
          include: {
            user: { select: { id: true, name: true, email: true } },
            event: {
              include: { venue: true },
            },
            category: true,
          },
        },
        showSeat: {
          include: {
            seat: true,
          },
        },
      },
    })

    if (!offer) throw new AppError('Offer not found or invalid token', 404)

    // Fetch pricing for this event & category
    const eventCategory = await prisma.eventSeatCategory.findUnique({
      where: {
        eventId_categoryId: {
          eventId: offer.waitlistEntry.eventId,
          categoryId: offer.waitlistEntry.categoryId,
        },
      },
    })

    const price = eventCategory ? parseFloat(eventCategory.price.toString()) : 0
    const now = new Date()
    const isExpired = offer.status === 'EXPIRED' || offer.expiresAt < now
    const remainingSeconds = Math.max(0, Math.floor((offer.expiresAt.getTime() - now.getTime()) / 1000))

    return Response.json({
      offer: {
        id: offer.id,
        token: offer.token,
        status: isExpired && offer.status === 'PENDING' ? 'EXPIRED' : offer.status,
        expiresAt: offer.expiresAt,
        remainingSeconds,
        event: {
          id: offer.waitlistEntry.event.id,
          title: offer.waitlistEntry.event.title,
          date: offer.waitlistEntry.event.date,
          venueName: offer.waitlistEntry.event.venue.name,
          venueAddress: `${offer.waitlistEntry.event.venue.address}, ${offer.waitlistEntry.event.venue.city}`,
        },
        category: {
          id: offer.waitlistEntry.category.id,
          name: offer.waitlistEntry.category.name,
          color: offer.waitlistEntry.category.color,
          price,
        },
        seat: {
          id: offer.showSeat.id,
          label: offer.showSeat.seat.label,
          row: offer.showSeat.seat.row,
          number: offer.showSeat.seat.number,
        },
        recipient: {
          name: offer.waitlistEntry.user.name,
          email: offer.waitlistEntry.user.email,
        },
      },
    })
  } catch (error) {
    return errorResponse(error)
  }
}
