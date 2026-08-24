/**
 * GET  /api/events        — List/filter published events
 * POST /api/events        — Create event (ORGANISER|ADMIN)
 */

import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireOrganiser, requireAuth } from '@/lib/rbac'
import { errorResponse, AppError } from '@/lib/errors'

const createEventSchema = z.object({
  venueId: z.string().cuid(),
  title: z.string().min(3).max(200),
  description: z.string().optional(),
  type: z.enum(['MOVIE', 'CONCERT', 'SPORTS', 'THEATRE', 'OTHER']),
  date: z.string().datetime(),
  doorTime: z.string().datetime().optional(),
  imageUrl: z.string().url().optional(),
  status: z.enum(['DRAFT', 'PUBLISHED']).default('DRAFT'),
  seatCategories: z.array(z.object({
    categoryId: z.string().cuid(),
    price: z.number().min(0),
  })).min(1, 'At least one seat category with price is required'),
})

// GET — public, no auth required
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const type = searchParams.get('type')
    const search = searchParams.get('q')
    const page = Math.max(1, parseInt(searchParams.get('page') ?? '1'))
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get('limit') ?? '20')))
    const skip = (page - 1) * limit

    const where: Record<string, unknown> = {
      status: 'PUBLISHED',
      date: { gte: new Date() },
    }

    if (type && ['MOVIE', 'CONCERT', 'SPORTS', 'THEATRE', 'OTHER'].includes(type)) {
      where.type = type
    }

    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ]
    }

    const [events, total] = await Promise.all([
      prisma.event.findMany({
        where,
        include: {
          venue: { select: { id: true, name: true, city: true } },
          eventSeatCategories: {
            include: { category: { select: { id: true, name: true, color: true } } },
            orderBy: { price: 'asc' },
          },
          _count: {
            select: {
              showSeats: true,
              bookings: { where: { status: 'CONFIRMED' } },
            },
          },
        },
        orderBy: { date: 'asc' },
        skip,
        take: limit,
      }),
      prisma.event.count({ where }),
    ])

    // Calculate available seats count for each event
    const eventsWithAvailability = await Promise.all(
      events.map(async (event) => {
        const availableCount = await prisma.showSeat.count({
          where: { eventId: event.id, status: 'AVAILABLE' },
        })
        return { ...event, availableSeats: availableCount }
      })
    )

    return Response.json({
      events: eventsWithAvailability,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    })
  } catch (error) {
    return errorResponse(error)
  }
}

// POST — requires ORGANISER or ADMIN
export async function POST(request: Request) {
  try {
    const user = await requireOrganiser()

    const body = await request.json().catch(() => {
      throw new AppError('Invalid JSON body', 400)
    })

    const parsed = createEventSchema.safeParse(body)
    if (!parsed.success) {
      return Response.json(
        { error: 'Validation failed', details: parsed.error.flatten().fieldErrors },
        { status: 422 }
      )
    }

    const { venueId, title, description, type, date, doorTime, imageUrl, status, seatCategories } = parsed.data

    // Verify venue exists and categories belong to it
    const venue = await prisma.venue.findUnique({
      where: { id: venueId },
      include: {
        seats: true,
        seatCategories: true,
      },
    })
    if (!venue) throw new AppError('Venue not found', 404)

    // Verify all category IDs belong to the venue
    const venueCategoryIds = new Set(venue.seatCategories.map((c) => c.id))
    for (const sc of seatCategories) {
      if (!venueCategoryIds.has(sc.categoryId)) {
        throw new AppError(`Category ${sc.categoryId} does not belong to venue ${venueId}`, 400)
      }
    }

    // Create event + EventSeatCategories + ShowSeats in one transaction
    const event = await prisma.$transaction(async (tx) => {
      const event = await tx.event.create({
        data: {
          venueId,
          organiserId: user.id,
          title,
          description,
          type,
          date: new Date(date),
          doorTime: doorTime ? new Date(doorTime) : undefined,
          imageUrl,
          status,
          totalSeats: venue.seats.length,
          eventSeatCategories: {
            create: seatCategories.map((sc) => ({
              categoryId: sc.categoryId,
              price: sc.price,
            })),
          },
        },
      })

      // Create ShowSeat for every seat in the venue
      if (venue.seats.length > 0) {
        await tx.showSeat.createMany({
          data: venue.seats.map((seat) => ({
            eventId: event.id,
            seatId: seat.id,
            status: 'AVAILABLE',
          })),
        })
      }

      return event
    })

    return Response.json({ event }, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
