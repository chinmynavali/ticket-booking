'use client'

import { useEffect, useState } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import Link from 'next/link'

interface OfferData {
  id: string
  token: string
  status: 'PENDING' | 'ACCEPTED' | 'EXPIRED'
  expiresAt: string
  remainingSeconds: number
  event: {
    id: string
    title: string
    date: string
    venueName: string
    venueAddress: string
  }
  category: {
    id: string
    name: string
    color: string
    price: number
  }
  seat: {
    id: string
    label: string
    row: string
    number: number
  }
  recipient: {
    name: string
    email: string
  }
}

export default function WaitlistAcceptPage() {
  const router = useRouter()
  const params = useParams()
  const token = params?.token as string
  const { status: authStatus } = useSession()

  const [offer, setOffer] = useState<OfferData | null>(null)
  const [loading, setLoading] = useState(true)
  const [claiming, setClaiming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [timeLeft, setTimeLeft] = useState<string>('')
  const [isExpired, setIsExpired] = useState(false)

  // Fetch offer details
  useEffect(() => {
    if (!token) return

    async function fetchOffer() {
      try {
        const res = await fetch(`/api/waitlist/offer/${token}`)
        const data = await res.json()
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load offer details')
        }
        setOffer(data.offer)
        if (data.offer.status !== 'PENDING') {
          setIsExpired(true)
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to load offer details')
      } finally {
        setLoading(false)
      }
    }

    fetchOffer()
  }, [token])

  // Countdown timer
  useEffect(() => {
    if (!offer || offer.status !== 'PENDING') return

    const expiryTime = new Date(offer.expiresAt).getTime()

    const interval = setInterval(() => {
      const now = new Date().getTime()
      const distance = expiryTime - now

      if (distance <= 0) {
        clearInterval(interval)
        setTimeLeft('00:00')
        setIsExpired(true)
      } else {
        const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60))
        const seconds = Math.floor((distance % (1000 * 60)) / 1000)
        setTimeLeft(`${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`)
      }
    }, 1000)

    return () => clearInterval(interval)
  }, [offer])

  const handleAcceptOffer = async () => {
    if (!token || isExpired) return

    if (authStatus === 'unauthenticated') {
      router.push(`/auth/login?callbackUrl=/waitlist/accept/${token}`)
      return
    }

    setClaiming(true)
    setError(null)

    try {
      const res = await fetch(`/api/waitlist/offer/${token}/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to accept offer')
      }

      router.push(`/bookings/${data.bookingId}`)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to accept offer')
      setClaiming(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center text-charcoal-soft">
        Loading offer details...
      </div>
    )
  }

  if (!offer) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <div className="card-luxury p-8">
          <h1 className="text-3xl font-display text-burgundy mb-4">Offer Not Found</h1>
          <p className="text-charcoal-soft mb-6">{error || 'This waitlist offer link is invalid or expired.'}</p>
          <Link href="/events" className="btn-primary">Browse Events</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-12">
      {/* Header */}
      <div className="text-center mb-8">
        <div className="inline-block bg-gold-pale/80 text-burgundy border border-gold-light/60 px-3 py-1 text-xs font-bold uppercase tracking-widest mb-3 rounded-full">
          ✧ Waitlist Priority Offer
        </div>
        <h1 className="text-4xl text-burgundy font-display">A Seat Has Opened Up!</h1>
        <p className="text-charcoal-soft text-sm mt-2">
          Hello <strong>{offer.recipient.name}</strong>, you were next in line on our waitlist.
        </p>
      </div>

      {error && (
        <div className="mb-8 bg-red-100 border border-red-300 text-red-800 p-4 rounded text-center text-sm font-semibold">
          {error}
        </div>
      )}

      {/* Offer Ticket Card */}
      <div className="card-luxury p-8 relative overflow-hidden">
        {/* Status / Countdown */}
        {offer.status === 'ACCEPTED' ? (
          <div className="bg-emerald-100 text-emerald-900 border border-emerald-300 p-4 rounded text-center mb-6 font-bold text-sm">
            ✓ This offer was already claimed and confirmed.
          </div>
        ) : isExpired ? (
          <div className="bg-red-100 text-red-900 border border-red-300 p-4 rounded text-center mb-6 font-bold text-sm">
            ✕ This offer has expired and the seat was offered to the next customer in line.
          </div>
        ) : (
          <div className="bg-ivory/80 border border-gold-light/40 p-4 rounded text-center mb-6">
            <p className="text-[11px] font-bold uppercase tracking-wider text-charcoal-soft mb-1">
              Time Remaining to Claim
            </p>
            <div className="text-4xl font-display font-bold text-burgundy">
              {timeLeft || 'Calculating...'}
            </div>
            <p className="text-[10px] text-charcoal-soft mt-1">
              If not claimed before timer expires, seat will automatically escalate to the next waiter.
            </p>
          </div>
        )}

        {/* Event & Seat Details */}
        <div className="space-y-6">
          <div>
            <p className="text-[10px] uppercase font-bold tracking-widest text-gold mb-1">Performance</p>
            <h2 className="text-2xl font-display text-burgundy font-bold">{offer.event.title}</h2>
            <p className="text-sm text-charcoal-soft mt-1">
              📍 {offer.event.venueName} — {offer.event.venueAddress}
            </p>
            <p className="text-sm font-semibold text-charcoal mt-1">
              📅 {new Date(offer.event.date).toLocaleDateString('en-IN', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} at {new Date(offer.event.date).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
            </p>
          </div>

          <div className="p-4 bg-ivory/50 rounded border border-gold-light/30 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded border-2 flex items-center justify-center font-bold text-burgundy bg-white shadow-xs"
                style={{ borderColor: offer.category.color }}
              >
                {offer.seat.label}
              </div>
              <div>
                <p className="font-bold text-sm text-burgundy">{offer.category.name}</p>
                <p className="text-xs text-charcoal-soft">Row {offer.seat.row}, Seat {offer.seat.number}</p>
              </div>
            </div>

            <div className="text-right">
              <p className="text-[10px] font-bold uppercase tracking-wider text-charcoal-soft">Price</p>
              <p className="text-xl font-bold text-burgundy">₹{offer.category.price}</p>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="mt-8 pt-6 border-t border-gold-light/30 flex flex-col gap-3">
          {offer.status === 'ACCEPTED' ? (
            <Link href="/bookings" className="btn-primary text-center">
              View My Bookings →
            </Link>
          ) : isExpired ? (
            <Link href={`/events/${offer.event.id}`} className="btn-outline text-center">
              Back to Event Page
            </Link>
          ) : (
            <button
              onClick={handleAcceptOffer}
              disabled={claiming || isExpired}
              className="btn-primary w-full py-4 text-base tracking-wider uppercase font-bold"
            >
              {claiming ? 'Confirming Reservation...' : 'Claim Seat & Confirm Booking →'}
            </button>
          )}

          <div className="text-center mt-2">
            <Link href="/events" className="text-xs text-charcoal-soft hover:text-burgundy">
              Browse other events
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
