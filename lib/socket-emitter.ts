/**
 * Socket.io emitter — server-side broadcast utility.
 *
 * This module provides a lightweight way to emit seat status updates
 * from anywhere in the server code (booking engine, expiry jobs, etc.)
 * without importing the full Socket.io server.
 *
 * The Socket.io server instance is stored on the global object so it
 * survives Next.js hot reloads in development.
 *
 * FALLBACK GUARANTEE: If the socket server is not available, this function
 * logs a warning and returns gracefully. The seat map remains correct on
 * the next poll/refresh — realtime is an enhancement, not the source of truth.
 */

import type { Server as SocketServer } from 'socket.io'
import { logger } from '@/lib/logger'

const globalForSocket = globalThis as unknown as {
  socketServer: SocketServer | undefined
}

export function setSocketServer(io: SocketServer) {
  globalForSocket.socketServer = io
}

export function getSocketServer(): SocketServer | undefined {
  return globalForSocket.socketServer
}

export interface SeatUpdatePayload {
  showSeatId: string
  status: 'AVAILABLE' | 'HELD' | 'BOOKED'
}

/**
 * Emit a seat status update to all clients subscribed to the event room.
 * Room name: `event:{eventId}`
 *
 * Clients use this to update the seat map in real time without polling.
 */
export async function emitSeatUpdate(
  eventId: string,
  payload: SeatUpdatePayload
): Promise<void> {
  const io = getSocketServer()
  if (!io) {
    logger.warn('socket.emit.no_server', {
      eventId,
      showSeatId: payload.showSeatId,
      action: 'socket.emit',
    })
    return
  }

  try {
    io.to(`event:${eventId}`).emit('seat:update', payload)
    logger.info('socket.emit.success', {
      eventId,
      showSeatId: payload.showSeatId,
      status: payload.status,
      action: 'socket.emit',
    })
  } catch (error) {
    logger.error('socket.emit.failed', {
      eventId,
      showSeatId: payload.showSeatId,
      action: 'socket.emit',
      error: String(error),
    })
    // Never propagate socket errors — booking engine must remain operational
  }
}
