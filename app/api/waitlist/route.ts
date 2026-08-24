/**
 * POST /api/waitlist — Join waitlist for a specific event + category
 * GET  /api/waitlist — List my waitlist entries
 */

import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireCustomer } from '@/lib/rbac'
import { errorResponse, AppError } from '@/lib/errors'

const joinWaitlistSchema = z.object({
  eventId: z.string().cuid(),
  categoryId: z.string().cuid(),
})

export async function POST(request: Request) {
  try {
    const user = await requireCustomer()

    const body = await request.json().catch(() => {
      throw new AppError('Invalid JSON body', 400)
    })

    const parsed = joinWaitlistSchema.safeParse(body)
    if (!parsed.success) {
      return Response.json(
        { error: 'Validation failed', details: parsed.error.flatten().fieldErrors },
        { status: 422 }
      )
    }

    const { eventId, categoryId } = parsed.data

    // Check if seats are actually sold out for this category
    const availableSeats = await prisma.showSeat.count({
      where: {
        eventId,
        seat: { categoryId },
        status: 'AVAILABLE',
      },
    })

    if (availableSeats > 0) {
      throw new AppError('Seats are still available for this category', 400)
    }

    // Check for duplicate active entry
    const existing = await prisma.waitlistEntry.findFirst({
      where: {
        userId: user.id,
        eventId,
        categoryId,
        status: 'WAITING',
      },
    })

    if (existing) {
      throw new AppError('You are already on the waitlist for this category', 409)
    }

    // Join waitlist
    const entry = await prisma.waitlistEntry.create({
      data: {
        userId: user.id,
        eventId,
        categoryId,
        status: 'WAITING',
      },
    })

    return Response.json({ entry }, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function GET(request: Request) {
  try {
    const user = await requireCustomer()

    const entries = await prisma.waitlistEntry.findMany({
      where: { userId: user.id },
      include: {
        event: { select: { id: true, title: true, date: true } },
        category: { select: { id: true, name: true, color: true } },
        offers: {
          where: { status: 'PENDING' }, // Include active offers if any
        },
      },
      orderBy: { createdAt: 'desc' },
    })

    return Response.json({ entries })
  } catch (error) {
    return errorResponse(error)
  }
}
