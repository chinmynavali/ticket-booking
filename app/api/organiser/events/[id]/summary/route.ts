/**
 * GET /api/organiser/events/:id/summary — Detailed event booking & revenue summary
 */

import { prisma } from '@/lib/prisma'
import { requireOrganiser } from '@/lib/rbac'
import { errorResponse, AppError } from '@/lib/errors'

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function GET(_request: Request, { params }: RouteParams) {
  try {
    const user = await requireOrganiser()
    const { id } = await params

    const event = await prisma.event.findUnique({
      where: { id },
      include: {
        venue: {
          include: {
            seatCategories: { orderBy: { sortOrder: 'asc' } },
          },
        },
        eventSeatCategories: {
          include: { category: true },
          orderBy: { price: 'asc' },
        },
      },
    })

    if (!event) throw new AppError('Event not found', 404)
    if (user.role !== 'ADMIN' && event.organiserId !== user.id) {
      throw new AppError('You do not have permission to view this event summary', 403)
    }

    // Aggregate confirmed bookings & total revenue
    const confirmedBookings = await prisma.booking.findMany({
      where: { eventId: id, status: 'CONFIRMED' },
      include: {
        user: { select: { id: true, name: true, email: true } },
        bookingSeats: {
          include: {
            showSeat: {
              include: {
                seat: { include: { category: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    })

    const totalRevenue = confirmedBookings.reduce(
      (sum, b) => sum + parseFloat(b.totalAmount.toString()),
      0
    )

    const totalTicketsSold = confirmedBookings.reduce(
      (sum, b) => sum + b.bookingSeats.length,
      0
    )

    // Seat status breakdown
    const seatCounts = await prisma.showSeat.groupBy({
      by: ['status'],
      where: { eventId: id },
      _count: { status: true },
    })

    const seatStatusSummary = {
      AVAILABLE: 0,
      HELD: 0,
      BOOKED: 0,
    }
    seatCounts.forEach((sc) => {
      seatStatusSummary[sc.status as keyof typeof seatStatusSummary] = sc._count.status
    })

    // Category-level breakdown (sales + revenue)
    const categoryBreakdown = event.eventSeatCategories.map((esc) => {
      const soldSeats = confirmedBookings
        .flatMap((b) => b.bookingSeats)
        .filter((bs) => bs.showSeat.seat.categoryId === esc.categoryId)

      const soldCount = soldSeats.length
      const price = parseFloat(esc.price.toString())
      const revenue = soldCount * price

      return {
        categoryId: esc.categoryId,
        categoryName: esc.category.name,
        color: esc.category.color,
        price,
        soldCount,
        revenue,
      }
    })

    // Waitlist queue counts per category
    const waitlistStats = await prisma.waitlistEntry.groupBy({
      by: ['categoryId', 'status'],
      where: { eventId: id },
      _count: { status: true },
    })

    const waitlistSummary: Record<string, { WAITING: number; OFFERED: number; BOOKED: number }> = {}
    event.venue.seatCategories.forEach((cat) => {
      waitlistSummary[cat.id] = { WAITING: 0, OFFERED: 0, BOOKED: 0 }
    })
    waitlistStats.forEach((ws) => {
      if (waitlistSummary[ws.categoryId]) {
        waitlistSummary[ws.categoryId][ws.status as 'WAITING' | 'OFFERED' | 'BOOKED'] = ws._count.status
      }
    })

    return Response.json({
      event: {
        id: event.id,
        title: event.title,
        type: event.type,
        status: event.status,
        date: event.date,
        venue: event.venue.name,
        totalSeats: event.totalSeats,
      },
      metrics: {
        totalRevenue,
        totalTicketsSold,
        occupancyRate: event.totalSeats > 0 ? (totalTicketsSold / event.totalSeats) * 100 : 0,
        seatStatusSummary,
      },
      categoryBreakdown,
      waitlistSummary,
      recentBookings: confirmedBookings.map((b) => ({
        id: b.id,
        reference: b.reference,
        customerName: b.user.name,
        customerEmail: b.user.email,
        seatLabels: b.bookingSeats.map((bs) => bs.showSeat.seat.label),
        totalAmount: parseFloat(b.totalAmount.toString()),
        createdAt: b.createdAt,
      })),
    })
  } catch (error) {
    return errorResponse(error)
  }
}
