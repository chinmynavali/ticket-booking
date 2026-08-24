/**
 * Custom Next.js server with Socket.io integration.
 *
 * WHY A CUSTOM SERVER:
 * Next.js's default server doesn't support WebSocket upgrades.
 * This custom server wraps Next.js and adds Socket.io on the same port.
 *
 * Socket.io rooms:
 *   - `event:{eventId}` — clients join this room when viewing a seat map
 *
 * The server is started by `npm run dev` (node server.js).
 * In production, `NODE_ENV=production node server.js`.
 *
 * LOCAL DEV CRON:
 * A setInterval runs the expiry jobs every 60s locally.
 * In production (Vercel/Render), configure external cron triggers instead.
 */

/* eslint-disable @typescript-eslint/no-require-imports */
const { createServer } = require('http')
const { parse } = require('url')
const next = require('next')
const { Server } = require('socket.io')

const dev = process.env.NODE_ENV !== 'production'
const port = parseInt(process.env.PORT ?? '3000', 10)

const app = next({ dev })
const handle = app.getRequestHandler()

app.prepare().then(() => {
  const httpServer = createServer((req, res) => {
    const parsedUrl = parse(req.url, true)
    handle(req, res, parsedUrl)
  })

  // ── Socket.io setup ────────────────────────────────────────────────────
  const io = new Server(httpServer, {
    cors: {
      origin: process.env.NEXT_PUBLIC_APP_URL ?? '*',
      methods: ['GET', 'POST'],
    },
    path: '/api/socket',
  })

  // Store io on global so booking engine can emit from API routes
  globalThis.socketServer = io

  io.on('connection', (socket) => {
    console.log('[socket] client connected:', socket.id)

    // Client joins event room to get real-time seat map updates
    socket.on('join:event', (eventId) => {
      if (typeof eventId === 'string' && eventId.length > 0) {
        socket.join(`event:${eventId}`)
        console.log(`[socket] ${socket.id} joined event:${eventId}`)
      }
    })

    socket.on('leave:event', (eventId) => {
      if (typeof eventId === 'string') {
        socket.leave(`event:${eventId}`)
      }
    })

    socket.on('disconnect', () => {
      console.log('[socket] client disconnected:', socket.id)
    })
  })

  // ── Local dev cron (runs expiry jobs every 60s) ────────────────────────
  if (dev) {
    const CRON_SECRET = process.env.CRON_SECRET ?? 'dev-cron-secret'
    const APP_URL = `http://localhost:${port}`

    const runCronJob = async (endpoint) => {
      try {
        const res = await fetch(`${APP_URL}${endpoint}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${CRON_SECRET}` },
        })
        const data = await res.json()
        console.log(`[cron] ${endpoint}:`, data)
      } catch (err) {
        console.error(`[cron] ${endpoint} failed:`, err.message)
      }
    }

    // Wait 30s before first run (let DB settle)
    setTimeout(() => {
      console.log('[cron] Starting local cron runner (60s interval)')
      setInterval(() => {
        runCronJob('/api/cron/expire-holds')
        runCronJob('/api/cron/expire-offers')
      }, 60_000)
    }, 30_000)
  }

  httpServer.listen(port, () => {
    console.log(`> Stagecraft running on http://localhost:${port}`)
    console.log(`> Socket.io path: /api/socket`)
    if (dev) console.log('> Local cron runner will start in 30s')
  })
})
