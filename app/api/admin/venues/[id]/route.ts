/**
 * GET    /api/admin/venues/:id — Venue details with categories & seat layout
 * DELETE /api/admin/venues/:id — Delete venue
 */

import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/rbac'
import { errorResponse, AppError } from '@/lib/errors'

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function GET(_request: Request, { params }: RouteParams) {
  try {
    await requireAdmin()
    const { id } = await params

    const venue = await prisma.venue.findUnique({
      where: { id },
      include: {
        seatCategories: {
          orderBy: { sortOrder: 'asc' },
        },
        seats: {
          orderBy: [{ row: 'asc' }, { number: 'asc' }],
          include: { category: true },
        },
        _count: {
          select: { events: true },
        },
      },
    })

    if (!venue) throw new AppError('Venue not found', 404)

    return Response.json({ venue })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function DELETE(_request: Request, { params }: RouteParams) {
  try {
    await requireAdmin()
    const { id } = await params

    const eventCount = await prisma.event.count({
      where: { venueId: id },
    })

    if (eventCount > 0) {
      throw new AppError('Cannot delete venue that has events associated with it', 400)
    }

    await prisma.venue.delete({
      where: { id },
    })

    return Response.json({ success: true, deletedVenueId: id })
  } catch (error) {
    return errorResponse(error)
  }
}
