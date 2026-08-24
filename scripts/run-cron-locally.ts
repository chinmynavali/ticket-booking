/**
 * Local cron runner for development.
 * Hits the cron endpoints every 60 seconds.
 */

const CRON_SECRET = process.env.CRON_SECRET || 'dev-cron-secret'
const PORT = process.env.PORT || 3000
const BASE_URL = `http://localhost:${PORT}`

async function runCronJob(endpoint: string) {
  try {
    const res = await fetch(`${BASE_URL}${endpoint}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${CRON_SECRET}`,
      },
    })
    const data = await res.json()
    console.log(`[cron] ${endpoint} ->`, data)
  } catch (error) {
    console.error(`[cron] ${endpoint} failed:`, error)
  }
}

console.log('Starting local cron runner. Press Ctrl+C to stop.')
console.log(`Target: ${BASE_URL}`)

setInterval(() => {
  runCronJob('/api/cron/expire-holds')
  runCronJob('/api/cron/expire-offers')
}, 60000)
