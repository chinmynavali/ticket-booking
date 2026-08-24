/**
 * Structured logger for the ticket booking system.
 * All concurrency-sensitive operations MUST use this logger so that races
 * can be audited after the fact.
 *
 * Fields logged on every structured event:
 *   requestId, userId, action, bookingId, showSeatId, holdId, level, timestamp
 */

export type LogLevel = 'info' | 'warn' | 'error' | 'debug'

interface LogContext {
  requestId?: string
  userId?: string
  action?: string
  bookingId?: string
  showSeatId?: string | string[]
  holdId?: string
  eventId?: string
  waitlistEntryId?: string
  offerId?: string
  [key: string]: unknown
}

function log(level: LogLevel, message: string, context: LogContext = {}) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...context,
  }

  // In production, this should be replaced with a real structured logging provider
  // (e.g., Pino, Winston, Datadog). For now, console.log with JSON serialization.
  if (level === 'error') {
    console.error(JSON.stringify(entry))
  } else if (level === 'warn') {
    console.warn(JSON.stringify(entry))
  } else {
    console.log(JSON.stringify(entry))
  }
}

export const logger = {
  info: (message: string, context?: LogContext) => log('info', message, context),
  warn: (message: string, context?: LogContext) => log('warn', message, context),
  error: (message: string, context?: LogContext) => log('error', message, context),
  debug: (message: string, context?: LogContext) => log('debug', message, context),
}
