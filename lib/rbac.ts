/**
 * RBAC helper — used in every protected API route.
 * Never rely on client-sent role claims — always read from the server session.
 *
 * IDOR protection: getServerSession provides the authenticated user's ID.
 * All queries must filter by userId === session.user.id.
 */

import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { AppError } from '@/lib/errors'
import type { Role } from '@prisma/client'

type AllowedRole = 'CUSTOMER' | 'ORGANISER' | 'ADMIN'

/**
 * Require authentication. Throws 401 if not logged in.
 * Returns the session user.
 */
export async function requireAuth() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    throw new AppError('Authentication required', 401)
  }
  return session.user
}

/**
 * Require a specific role (or higher). Throws 401/403 as appropriate.
 * Role hierarchy: ADMIN > ORGANISER > CUSTOMER
 */
export async function requireRole(allowedRoles: AllowedRole[]) {
  const user = await requireAuth()

  if (!allowedRoles.includes(user.role as AllowedRole)) {
    throw new AppError('You do not have permission to perform this action', 403)
  }

  return user
}

/**
 * Require ADMIN role.
 */
export async function requireAdmin() {
  return requireRole(['ADMIN'])
}

/**
 * Require ORGANISER or ADMIN role.
 */
export async function requireOrganiser() {
  return requireRole(['ORGANISER', 'ADMIN'])
}

/**
 * Require any authenticated user (CUSTOMER, ORGANISER, or ADMIN).
 */
export async function requireCustomer() {
  return requireAuth()
}

/**
 * Verify that the cron request is authenticated with the shared secret.
 * Used in /api/cron/* routes.
 */
export function verifyCronSecret(request: Request): void {
  const authHeader = request.headers.get('authorization')
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    throw new AppError('Unauthorized cron request', 401)
  }
}
