/**
 * Custom application error class.
 * All API routes should catch AppError and return the statusCode.
 * Other errors should be caught, logged with full detail, and returned as 500
 * with only a sanitized message to the client (never expose stack traces).
 */
export class AppError extends Error {
  constructor(
    public readonly message: string,
    public readonly statusCode: number = 500,
    public readonly code?: string
  ) {
    super(message)
    this.name = 'AppError'
  }
}

/**
 * Sanitize an unknown error for client response.
 * NEVER send raw error.message or stack to the client for non-AppErrors.
 */
export function sanitizeError(error: unknown): { message: string; statusCode: number } {
  if (error instanceof AppError) {
    return { message: error.message, statusCode: error.statusCode }
  }
  // Log the real error server-side (caller is responsible for that)
  return { message: 'An unexpected error occurred. Please try again.', statusCode: 500 }
}

/**
 * Creates a JSON error response. Use in API route catch blocks.
 */
export function errorResponse(error: unknown): Response {
  const { message, statusCode } = sanitizeError(error)
  return Response.json({ error: message }, { status: statusCode })
}
