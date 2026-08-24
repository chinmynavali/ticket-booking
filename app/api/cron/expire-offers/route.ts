/**
 * POST /api/cron/expire-offers — Expire overdue waitlist offers
 * Secured by CRON_SECRET header.
 */

import { verifyCronSecret } from '@/lib/rbac'
import { expireOverdueOffers } from '@/lib/waitlist/expire-offers'
import { errorResponse } from '@/lib/errors'

export async function POST(request: Request) {
  try {
    verifyCronSecret(request)

    const result = await expireOverdueOffers()

    return Response.json(result)
  } catch (error) {
    return errorResponse(error)
  }
}
