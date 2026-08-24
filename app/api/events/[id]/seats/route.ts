/**
 * GET /api/events/:id/seats — Retrieve the interactive seat map
 */

import { prisma } from '@/lib/prisma'
import { errorResponse, AppError } from '@/lib/errors'

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function GET(request: Request, { params }: RouteParams) {
  try {
    const { id: eventId } = await params

    // Fetch the event to ensure it exists and get venue info
    const event = await prisma.event.findUnique({
      where: { id: eventId },
      include: {
        venue: { select: { id: true, name: true } },
      },
    })

    if (!event) throw new AppError('Event not found', 404)

    // Fetch all showSeats for this event, including static seat details and category pricing
    const showSeats = await prisma.showSeat.findMany({
      where: { eventId },
      include: {
        seat: {
          include: {
            category: { select: { id: true, name: true, color: true } },
          },
        },
      },
    })

    // Fetch category pricing for this event
    const eventCategories = await prisma.eventSeatCategory.findMany({
      where: { eventId },
      include: {
        category: { select: { id: true, name: true, color: true, sortOrder: true } },
      },
      orderBy: { category: { sortOrder: 'asc' } },
    })

    // Map the DB structure to a flat, client-friendly structure
    const seatMap = showSeats.map((ss) => {
      // Find the price for this category
      const pricing = eventCategories.find((c) => c.categoryId === ss.seat.categoryId)

      return {
        showSeatId: ss.id,
        status: ss.status, // 'AVAILABLE' | 'HELD' | 'BOOKED'
        row: ss.seat.row,
        number: ss.seat.number,
        label: ss.seat.label,
        category: {
          id: ss.seat.category.id,
          name: ss.seat.category.name,
          color: ss.seat.category.color,
          price: pricing ? parseFloat(pricing.price.toString()) : 0,
        },
      }
    })

    // Group seats by row for easier frontend rendering
    const rows: Record<string, typeof seatMap> = {}
    for (const seat of seatMap) {
      if (!rows[seat.row]) rows[seat.row] = []
      rows[seat.row].push(seat)
    }

    // Sort seats within each row by number
    for (const row in rows) {
      rows[row].sort((a, b) => a.number - b.number)
    }

    return Response.json({
      eventId,
      venue: event.venue,
      categories: eventCategories.map((ec) => ({
        id: ec.category.id,
        name: ec.category.name,
        color: ec.category.color,
        price: parseFloat(ec.price.toString()),
      })),
      seatMap: rows,
      totalSeats: seatMap.length,
    })
  } catch (error) {
    return errorResponse(error)
  }
}
