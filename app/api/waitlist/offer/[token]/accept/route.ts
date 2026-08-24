/**
 * POST /api/waitlist/offer/:token/accept — Accept a waitlist offer
 */

import { requireCustomer } from '@/lib/rbac'
import { acceptWaitlistOffer } from '@/lib/waitlist/assign'
import { errorResponse } from '@/lib/errors'

interface RouteParams {
  params: Promise<{ token: string }>
}

export async function POST(request: Request, { params }: RouteParams) {
  try {
    const { token } = await params
    const user = await requireCustomer()

    const { bookingId } = await acceptWaitlistOffer(token, user.id)

    return Response.json({ success: true, bookingId }, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
