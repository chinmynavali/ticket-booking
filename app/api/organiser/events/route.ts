/**
 * GET /api/organiser/events — List organiser's events
 */

import { prisma } from '@/lib/prisma'
import { requireOrganiser } from '@/lib/rbac'
import { errorResponse } from '@/lib/errors'

export async function GET() {
  try {
    const user = await requireOrganiser()

    const events = await prisma.event.findMany({
      where: { organiserId: user.id },
      include: {
        venue: { select: { name: true } },
        _count: {
          select: {
            bookings: { where: { status: 'CONFIRMED' } },
            showSeats: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    })

    return Response.json({ events })
  } catch (error) {
    return errorResponse(error)
  }
}
