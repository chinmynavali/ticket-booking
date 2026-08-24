/**
 * QR Code generation utility.
 * Encodes booking reference as a data URL verification link.
 * Falls back gracefully if generation fails.
 */

import QRCode from 'qrcode'
import { logger } from '@/lib/logger'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'

/**
 * Generate a QR code data URL for a booking reference.
 * The QR encodes a verifiable URL that a ticket scanner can open to confirm the booking.
 */
export async function generateQRCode(bookingReference: string): Promise<string> {
  const url = `${APP_URL}/verify/${bookingReference}`

  try {
    const dataUrl = await QRCode.toDataURL(url, {
      errorCorrectionLevel: 'H',
      type: 'image/png',
      width: 300,
      margin: 2,
      color: {
        dark: '#1C1C1E',  // charcoal
        light: '#F5F0E8', // ivory background
      },
    })
    return dataUrl
  } catch (error) {
    logger.error('qr.generate.failed', {
      bookingReference,
      error: String(error),
    })
    // Return empty string — booking still succeeds
    return ''
  }
}
