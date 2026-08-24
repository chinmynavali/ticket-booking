/**
 * POST /api/cron/expire-holds — Expire overdue seat holds
 * Secured by CRON_SECRET header.
 */

import { verifyCronSecret } from '@/lib/rbac'
import { expireOverdueHolds } from '@/lib/booking/expire'
import { errorResponse } from '@/lib/errors'

export async function POST(request: Request) {
  try {
    verifyCronSecret(request)

    const result = await expireOverdueHolds()

    return Response.json(result)
  } catch (error) {
    return errorResponse(error)
  }
}
