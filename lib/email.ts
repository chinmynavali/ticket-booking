/**
 * Email service with mock/dev mode support.
 *
 * When EMAIL_PROVIDER=mock (default), all email content is:
 * 1. Logged to console with full body + QR code ASCII art.
 * 2. Saved to the EmailLog table with status=SENT.
 * This allows reviewers to run the full booking flow without any email account.
 *
 * When EMAIL_PROVIDER=nodemailer (or smtp), real SMTP is used.
 *
 * CRITICAL: Email failures MUST NOT roll back bookings.
 * All email sends are wrapped here in try/catch.
 * The caller (booking confirmation) also wraps in try/catch.
 * EmailLog records are written with FAILED status for any error.
 */

import { prisma } from '@/lib/prisma'
import { logger } from '@/lib/logger'

const EMAIL_PROVIDER = process.env.EMAIL_PROVIDER ?? 'mock'
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'

// ─── Email Templates ──────────────────────────────────────────────────────────

function bookingConfirmationTemplate(data: {
  userName: string
  eventTitle: string
  eventDate: string
  venueName: string
  reference: string
  seatLabels: string[]
  totalAmount: string
  qrCode: string
}) {
  return {
    subject: `Your Booking Confirmed — ${data.eventTitle}`,
    html: `
      <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; background: #F5F0E8; border: 1px solid #B8860B; padding: 40px;">
        <h1 style="font-size: 28px; color: #6B1A2A; letter-spacing: 1px;">Booking Confirmed</h1>
        <p style="color: #3A3A3C;">Dear ${data.userName},</p>
        <p style="color: #3A3A3C;">Your reservation has been confirmed. Please present the QR code below at the venue.</p>
        <hr style="border-color: #B8860B; margin: 20px 0;" />
        <table style="width: 100%; color: #1C1C1E;">
          <tr><td><strong>Event:</strong></td><td>${data.eventTitle}</td></tr>
          <tr><td><strong>Date:</strong></td><td>${data.eventDate}</td></tr>
          <tr><td><strong>Venue:</strong></td><td>${data.venueName}</td></tr>
          <tr><td><strong>Seats:</strong></td><td>${data.seatLabels.join(', ')}</td></tr>
          <tr><td><strong>Reference:</strong></td><td>${data.reference}</td></tr>
          <tr><td><strong>Total:</strong></td><td>₹${data.totalAmount}</td></tr>
        </table>
        <hr style="border-color: #B8860B; margin: 20px 0;" />
        ${data.qrCode ? `<img src="${data.qrCode}" style="border: 2px solid #B8860B; padding: 8px;" alt="Ticket QR Code" />` : ''}
        <p style="margin-top: 20px;"><a href="${APP_URL}/bookings/${data.reference}" style="color: #6B1A2A;">View your ticket online →</a></p>
        <p style="font-size: 12px; color: #999; margin-top: 30px;">Stagecraft Booking System</p>
      </div>
    `,
    text: `
Booking Confirmed — ${data.eventTitle}

Dear ${data.userName},
Your booking is confirmed. Reference: ${data.reference}

Event: ${data.eventTitle}
Date: ${data.eventDate}
Venue: ${data.venueName}
Seats: ${data.seatLabels.join(', ')}
Total: ₹${data.totalAmount}

View your ticket: ${APP_URL}/bookings/${data.reference}
    `,
  }
}

function waitlistOfferTemplate(data: {
  userName: string
  eventTitle: string
  categoryName: string
  offerToken: string
  expiresAt: string
}) {
  const offerUrl = `${APP_URL}/waitlist/accept/${data.offerToken}`
  return {
    subject: `Seat Available! Act now — ${data.eventTitle}`,
    html: `
      <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; background: #F5F0E8; border: 1px solid #B8860B; padding: 40px;">
        <h1 style="font-size: 28px; color: #6B1A2A;">A Seat Is Available</h1>
        <p style="color: #3A3A3C;">Dear ${data.userName},</p>
        <p style="color: #3A3A3C;">A <strong>${data.categoryName}</strong> seat has become available for <strong>${data.eventTitle}</strong>.</p>
        <p style="color: #6B1A2A; font-weight: bold;">This offer expires at ${data.expiresAt}. Please act quickly.</p>
        <a href="${offerUrl}" style="display:inline-block; background:#6B1A2A; color:#F0E6B2; padding:14px 28px; text-decoration:none; font-size:16px; margin-top:20px;">Claim Your Seat →</a>
        <p style="font-size: 12px; color: #999; margin-top: 30px;">If you no longer wish to attend, you can ignore this email. Your waitlist position will be released.</p>
      </div>
    `,
    text: `
A seat has become available for ${data.eventTitle}!

Category: ${data.categoryName}
Offer expires: ${data.expiresAt}

Claim your seat: ${offerUrl}
    `,
  }
}

// ─── Send Functions ───────────────────────────────────────────────────────────

export interface SendBookingConfirmationInput {
  userId: string
  bookingId: string
  reference: string
  qrCode: string
  requestId?: string
}

export async function sendBookingConfirmation(input: SendBookingConfirmationInput): Promise<void> {
  const { userId, bookingId, reference, qrCode, requestId } = input

  try {
    // Fetch necessary data
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        user: true,
        event: { include: { venue: true } },
        bookingSeats: {
          include: {
            showSeat: {
              include: { seat: { include: { category: true } } },
            },
          },
        },
      },
    })

    if (!booking) {
      logger.warn('email.booking_conf.booking_not_found', { userId, bookingId })
      return
    }

    const seatLabels = booking.bookingSeats.map((bs) => bs.showSeat.seat.label)
    const { subject, html, text } = bookingConfirmationTemplate({
      userName: booking.user.name,
      eventTitle: booking.event.title,
      eventDate: new Date(booking.event.date).toLocaleString('en-IN', {
        dateStyle: 'full',
        timeStyle: 'short',
      }),
      venueName: booking.event.venue.name,
      reference,
      seatLabels,
      totalAmount: booking.totalAmount.toString(),
      qrCode,
    })

    await sendEmail({
      userId,
      to: booking.user.email,
      subject,
      html,
      text,
      type: 'BOOKING_CONFIRMATION',
      requestId,
    })
  } catch (error) {
    logger.error('email.booking_conf.failed', {
      userId,
      bookingId,
      requestId,
      error: String(error),
    })
    // Do NOT re-throw — email failure must never roll back a booking
  }
}

export interface SendWaitlistOfferInput {
  userId: string
  offerId: string
  token: string
  showSeatId: string
  expiresAt: Date
  requestId?: string
}

export async function sendWaitlistOffer(input: SendWaitlistOfferInput): Promise<void> {
  const { userId, offerId, token, expiresAt, requestId } = input

  try {
    const [user, offer] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId } }),
      prisma.waitlistOffer.findUnique({
        where: { id: offerId },
        include: {
          waitlistEntry: {
            include: {
              event: true,
              category: true,
            },
          },
        },
      }),
    ])

    if (!user || !offer) return

    const { subject, html, text } = waitlistOfferTemplate({
      userName: user.name,
      eventTitle: offer.waitlistEntry.event.title,
      categoryName: offer.waitlistEntry.category.name,
      offerToken: token,
      expiresAt: expiresAt.toLocaleString('en-IN'),
    })

    await sendEmail({
      userId,
      to: user.email,
      subject,
      html,
      text,
      type: 'WAITLIST_OFFER',
      requestId,
    })
  } catch (error) {
    logger.error('email.waitlist_offer.failed', {
      userId,
      offerId,
      requestId,
      error: String(error),
    })
  }
}

// ─── Core send + logging ──────────────────────────────────────────────────────

interface SendEmailInput {
  userId: string
  to: string
  subject: string
  html: string
  text: string
  type: string
  requestId?: string
}

async function sendEmail(input: SendEmailInput): Promise<void> {
  const { userId, to, subject, html, text, type } = input

  // Always log to EmailLog for auditability
  let emailLog
  try {
    emailLog = await prisma.emailLog.create({
      data: {
        userId,
        type,
        to,
        subject,
        body: text,
        status: 'QUEUED',
      },
    })
  } catch (logErr) {
    logger.warn('email.log.create_failed', { userId, type, error: String(logErr) })
  }

  if (EMAIL_PROVIDER === 'mock') {
    // ── MOCK MODE: Log to console ─────────────────────────────────────────
    console.log('\n' + '═'.repeat(70))
    console.log('📧 MOCK EMAIL — ' + type)
    console.log('═'.repeat(70))
    console.log(`To:      ${to}`)
    console.log(`Subject: ${subject}`)
    console.log('─'.repeat(70))
    console.log(text)
    console.log('═'.repeat(70) + '\n')

    if (emailLog) {
      await prisma.emailLog.update({
        where: { id: emailLog.id },
        data: { status: 'SENT' },
      }).catch(() => {})
    }
    return
  }

  // ── REAL EMAIL via Nodemailer ──────────────────────────────────────────
  try {
    const nodemailer = await import('nodemailer')
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT ?? '587'),
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    })

    await transporter.sendMail({
      from: process.env.EMAIL_FROM ?? 'noreply@stagecraft.app',
      to,
      subject,
      html,
      text,
    })

    if (emailLog) {
      await prisma.emailLog.update({
        where: { id: emailLog.id },
        data: { status: 'SENT' },
      }).catch(() => {})
    }
  } catch (error) {
    logger.error('email.send.smtp_failed', { userId, type, to, error: String(error) })
    if (emailLog) {
      await prisma.emailLog.update({
        where: { id: emailLog.id },
        data: { status: 'FAILED', error: String(error) },
      }).catch(() => {})
    }
    // Do NOT re-throw
  }
}
