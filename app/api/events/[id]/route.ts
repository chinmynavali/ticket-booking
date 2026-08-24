/**
 * GET  /api/events/:id        — Event detail
 * PATCH /api/events/:id       — Update event (ORGANISER who owns it, or ADMIN)
 */

import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireOrganiser } from '@/lib/rbac'
import { errorResponse, AppError } from '@/lib/errors'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function GET(_request: Request, { params }: RouteParams) {
  try {
    const { id } = await params

    const event = await prisma.event.findUnique({
      where: { id },
      include: {
        venue: true,
        organiser: { select: { id: true, name: true } },
        eventSeatCategories: {
          include: {
            category: {
              select: { id: true, name: true, color: true, sortOrder: true },
            },
          },
          orderBy: { price: 'asc' },
        },
      },
    })

    if (!event) throw new AppError('Event not found', 404)
    if (event.status !== 'PUBLISHED') {
      // Organiser/admin can see drafts, others cannot
      const session = await getServerSession(authOptions)
      const isOwner = session?.user?.id === event.organiserId
      const isAdmin = session?.user?.role === 'ADMIN'
      if (!isOwner && !isAdmin) {
        throw new AppError('Event not found', 404)
      }
    }

    // Get seat availability summary by category
    const availabilitySummary = await prisma.showSeat.groupBy({
      by: ['status'],
      where: { eventId: id },
      _count: { status: true },
    })

    return Response.json({
      event,
      availability: availabilitySummary.reduce((acc: Record<string, number>, row) => {
        acc[row.status] = row._count.status
        return acc
      }, {}),
    })
  } catch (error) {
    return errorResponse(error)
  }
}

const updateEventSchema = z.object({
  title: z.string().min(3).max(200).optional(),
  description: z.string().optional(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'CANCELLED']).optional(),
  date: z.string().datetime().optional(),
  imageUrl: z.string().url().optional(),
})

export async function PATCH(request: Request, { params }: RouteParams) {
  try {
    const { id } = await params
    const user = await requireOrganiser()

    const event = await prisma.event.findUnique({ where: { id } })
    if (!event) throw new AppError('Event not found', 404)

    // IDOR: organiser can only edit their own events (admin can edit any)
    if (user.role !== 'ADMIN' && event.organiserId !== user.id) {
      throw new AppError('You do not have permission to edit this event', 403)
    }

    const body = await request.json().catch(() => {
      throw new AppError('Invalid JSON body', 400)
    })

    const parsed = updateEventSchema.safeParse(body)
    if (!parsed.success) {
      return Response.json(
        { error: 'Validation failed', details: parsed.error.flatten().fieldErrors },
        { status: 422 }
      )
    }

    const updated = await prisma.event.update({
      where: { id },
      data: {
        ...parsed.data,
        date: parsed.data.date ? new Date(parsed.data.date) : undefined,
      },
    })

    return Response.json({ event: updated })
  } catch (error) {
    return errorResponse(error)
  }
}
