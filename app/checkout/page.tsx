'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'

interface SeatItem {
  id: string
  label: string
  categoryName: string
  price: number
}

export default function CheckoutPage() {
  const router = useRouter()
  const { data: session, status } = useSession()
  const [holdIds, setHoldIds] = useState<string[]>([])
  const [seatsMeta, setSeatsMeta] = useState<SeatItem[]>([])
  const [expiresAt, setExpiresAt] = useState<Date | null>(null)
  const [timeLeft, setTimeLeft] = useState<string>('10:00')
  const [isConfirming, setIsConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/auth/login?callbackUrl=/checkout')
      return
    }

    const storedHolds = sessionStorage.getItem('current_holds')
    const storedExpiry = sessionStorage.getItem('hold_expires_at')
    const storedSeats = sessionStorage.getItem('checkout_seats')

    if (!storedHolds || !storedExpiry) {
      router.push('/events') // No active holds
      return
    }

    const updateCheckoutState = window.setTimeout(() => {
      setHoldIds(JSON.parse(storedHolds))
      setExpiresAt(new Date(storedExpiry))
      if (storedSeats) {
        setSeatsMeta(JSON.parse(storedSeats))
      }
    }, 0)

    return () => window.clearTimeout(updateCheckoutState)
  }, [status, router])

  useEffect(() => {
    if (!expiresAt) return

    const interval = setInterval(() => {
      const now = new Date().getTime()
      const distance = expiresAt.getTime() - now

      if (distance <= 0) {
        clearInterval(interval)
        setTimeLeft('EXPIRED')
        setError('Your 10-minute seat hold has expired. The seats have been released back to inventory.')
      } else {
        const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60))
        const seconds = Math.floor((distance % (1000 * 60)) / 1000)
        setTimeLeft(`${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`)
      }
    }, 1000)

    return () => clearInterval(interval)
  }, [expiresAt])

  const handleConfirm = async () => {
    setIsConfirming(true)
    setError(null)

    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ holdIds }),
      })

      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.error || 'Failed to confirm booking')
      }

      sessionStorage.removeItem('current_holds')
      sessionStorage.removeItem('hold_expires_at')
      sessionStorage.removeItem('checkout_seats')
      sessionStorage.removeItem('checkout_eventId')

      router.push(`/bookings/${data.booking.id}`)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to confirm booking')
      setIsConfirming(false)
    }
  }

  const handleCancel = async () => {
    if (holdIds.length === 0) return
    
    // Attempt to release holds early
    for (const id of holdIds) {
      await fetch(`/api/holds/${id}`, { method: 'DELETE' }).catch(() => {})
    }
    
    sessionStorage.removeItem('current_holds')
    sessionStorage.removeItem('hold_expires_at')
    sessionStorage.removeItem('checkout_seats')
    sessionStorage.removeItem('checkout_eventId')
    router.push('/events')
  }

  const totalPrice = seatsMeta.reduce((sum, s) => sum + s.price, 0)

  if (status === 'loading' || holdIds.length === 0) {
    return <div className="min-h-[60vh] flex items-center justify-center text-charcoal-soft">Loading reservation...</div>
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-12">
      <div className="mb-8 border-b border-gold-light/30 pb-4">
        <h1 className="font-display text-4xl text-burgundy">Checkout & Reservation</h1>
        <p className="text-sm text-charcoal-soft mt-1 font-light">
          Your selected seats are temporarily held under your account.
        </p>
      </div>

      <div className="grid md:grid-cols-3 gap-8">
        {/* Left Column: Order Summary */}
        <div className="md:col-span-2 space-y-6">
          <div className="card-luxury p-8">
            <h2 className="text-2xl font-display text-burgundy mb-6 border-b border-gold-light/20 pb-3">
              Reserved Seats ({holdIds.length})
            </h2>

            {seatsMeta.length > 0 ? (
              <div className="divide-y divide-gray-100 mb-6">
                {seatsMeta.map((seat) => (
                  <div key={seat.id} className="py-3 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-sm bg-ivory border border-gold-light/50 flex items-center justify-center font-bold text-burgundy text-sm">
                        {seat.label}
                      </div>
                      <div>
                        <p className="font-bold text-sm text-burgundy">{seat.categoryName}</p>
                        <p className="text-[11px] text-charcoal-soft">Seat {seat.label}</p>
                      </div>
                    </div>
                    <p className="font-bold text-charcoal text-sm">₹{seat.price}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-charcoal-soft mb-6">
                You are holding {holdIds.length} seat{holdIds.length > 1 ? 's' : ''}.
              </p>
            )}

            {/* Price Calculations */}
            <div className="bg-ivory/60 p-4 rounded border border-gold-light/20 space-y-2 text-sm">
              <div className="flex justify-between text-charcoal-soft">
                <span>Subtotal ({holdIds.length} tickets)</span>
                <span>₹{totalPrice > 0 ? totalPrice : 'Calculated at booking'}</span>
              </div>
              <div className="flex justify-between text-charcoal-soft text-xs">
                <span>Booking & Venue Processing Fee</span>
                <span>₹0 (Complimentary)</span>
              </div>
              <div className="pt-2 border-t border-gold-light/30 flex justify-between font-bold text-base text-burgundy">
                <span>Total Amount Due</span>
                <span>₹{totalPrice > 0 ? totalPrice : 'Calculated at booking'}</span>
              </div>
            </div>
          </div>

          <div className="card-luxury p-6 bg-white border border-gold-light/30">
            <h3 className="font-display text-lg text-burgundy mb-2">Instant Ticket Delivery</h3>
            <p className="text-xs text-charcoal-soft font-light">
              Upon booking confirmation, your digital ticket containing a secure QR code will be issued immediately and delivered to <strong>{session?.user?.email}</strong>.
            </p>
          </div>
        </div>

        {/* Right Column: TTL Hold Countdown & Actions */}
        <div className="space-y-6">
          <div className="card-luxury p-6 text-center border-t-4 border-burgundy">
            <p className="text-[11px] font-bold uppercase tracking-wider text-charcoal-soft mb-2">
              Time Remaining on Hold
            </p>
            <div className={`text-4xl font-display font-bold mb-2 ${timeLeft === 'EXPIRED' ? 'text-red-600' : 'text-burgundy'}`}>
              {timeLeft}
            </div>
            <p className="text-[11px] text-charcoal-soft font-light">
              Seats will be automatically returned to the public map if not confirmed.
            </p>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-300 text-red-800 p-4 rounded text-xs font-semibold">
              {error}
            </div>
          )}

          <div className="card-luxury p-6 space-y-3">
            <button
              onClick={handleConfirm}
              disabled={isConfirming || timeLeft === 'EXPIRED'}
              className={`btn-primary w-full py-3.5 uppercase tracking-wider text-xs font-bold ${
                isConfirming || timeLeft === 'EXPIRED' ? 'opacity-50 cursor-not-allowed' : ''
              }`}
            >
              {isConfirming ? 'Confirming Ticket...' : 'Confirm & Issue Ticket →'}
            </button>

            <button
              onClick={handleCancel}
              disabled={isConfirming}
              className="btn-outline w-full py-2.5 uppercase tracking-wider text-xs font-bold"
            >
              Cancel & Release Seats
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
