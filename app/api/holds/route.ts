/**
 * POST /api/holds — Create a seat hold
 */

import { z } from 'zod'
import { requireCustomer } from '@/lib/rbac'
import { createSeatHolds } from '@/lib/booking/hold'
import { errorResponse, AppError } from '@/lib/errors'
import { emitSeatUpdate } from '@/lib/socket-emitter'
import { RateLimiterMemory } from 'rate-limiter-flexible'

// Basic rate limiter to prevent spam-holding: max 5 requests per minute per IP
const rateLimiter = new RateLimiterMemory({
  points: 5,
  duration: 60,
})

const createHoldSchema = z.object({
  eventId: z.string().cuid(),
  showSeatIds: z.array(z.string().cuid()).min(1).max(10),
})

export async function POST(request: Request) {
  try {
    const user = await requireCustomer()
    
    // Rate limit by user ID (or IP, but user ID is safer for auth'd routes)
    try {
      await rateLimiter.consume(user.id)
    } catch {
      throw new AppError('Too many hold requests. Please try again later.', 429)
    }

    const body = await request.json().catch(() => {
      throw new AppError('Invalid JSON body', 400)
    })

    const parsed = createHoldSchema.safeParse(body)
    if (!parsed.success) {
      return Response.json(
        { error: 'Validation failed', details: parsed.error.flatten().fieldErrors },
        { status: 422 }
      )
    }

    // Pass unique request ID for tracing
    const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()

    const { holds, expiresAt } = await createSeatHolds({
      userId: user.id,
      eventId: parsed.data.eventId,
      showSeatIds: parsed.data.showSeatIds,
      requestId,
    })

    // Emit realtime updates for each held seat (non-blocking)
    parsed.data.showSeatIds.forEach((showSeatId) => {
      emitSeatUpdate(parsed.data.eventId, { showSeatId, status: 'HELD' }).catch(() => {})
    })

    return Response.json({ holds, expiresAt }, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
