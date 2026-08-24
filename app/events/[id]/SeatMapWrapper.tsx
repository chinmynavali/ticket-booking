'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import SeatMap, { SeatData } from '@/components/SeatMap'

interface SeatMapWrapperProps {
  eventId: string
  initialSeatMap: Record<string, SeatData[]>
}

interface HoldResponse {
  holds: Array<{ id: string }>
  expiresAt: string
}

export default function SeatMapWrapper({ eventId, initialSeatMap }: SeatMapWrapperProps) {
  const router = useRouter()
  const { data: session } = useSession()
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [isHolding, setIsHolding] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Waitlist state
  const [showWaitlistModal, setShowWaitlistModal] = useState(false)
  const [selectedCategoryForWaitlist, setSelectedCategoryForWaitlist] = useState<string>('')
  const [joiningWaitlist, setJoiningWaitlist] = useState(false)
  const [waitlistSuccess, setWaitlistSuccess] = useState<string | null>(null)
  const [waitlistError, setWaitlistError] = useState<string | null>(null)

  // Extract categories and check availability
  const { categories, totalAvailableSeats } = useMemo(() => {
    const catMap = new Map<string, { id: string; name: string; color: string; price: number; available: number; total: number }>()
    let totalAvail = 0

    Object.values(initialSeatMap).forEach((seats) => {
      seats.forEach((s) => {
        const existing = catMap.get(s.category.id) || {
          id: s.category.id,
          name: s.category.name,
          color: s.category.color,
          price: s.category.price,
          available: 0,
          total: 0,
        }
        existing.total += 1
        if (s.status === 'AVAILABLE') {
          existing.available += 1
          totalAvail += 1
        }
        catMap.set(s.category.id, existing)
      })
    })

    return {
      categories: Array.from(catMap.values()),
      totalAvailableSeats: totalAvail,
    }
  }, [initialSeatMap])

  const handleContinue = async () => {
    if (selectedIds.length === 0) return

    setIsHolding(true)
    setError(null)

    try {
      const res = await fetch('/api/holds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId, showSeatIds: selectedIds }),
      })

      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.error || 'Failed to hold seats')
      }

      const holdData = data as HoldResponse
      const holdIds = holdData.holds.map((hold) => hold.id)
      sessionStorage.setItem('current_holds', JSON.stringify(holdIds))
      sessionStorage.setItem('hold_expires_at', holdData.expiresAt)
      sessionStorage.setItem('checkout_eventId', eventId)

      // Collect selected seat metadata
      const selectedSeatsMeta: Array<{ id: string; label: string; categoryName: string; price: number }> = []
      Object.values(initialSeatMap).forEach((seats) => {
        seats.forEach((s) => {
          if (selectedIds.includes(s.showSeatId)) {
            selectedSeatsMeta.push({
              id: s.showSeatId,
              label: s.label,
              categoryName: s.category.name,
              price: s.category.price,
            })
          }
        })
      })
      sessionStorage.setItem('checkout_seats', JSON.stringify(selectedSeatsMeta))

      router.push(`/checkout`)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to hold seats')
      setIsHolding(false)
    }
  }

  const handleJoinWaitlist = async () => {
    if (!selectedCategoryForWaitlist) return

    if (!session?.user) {
      router.push(`/auth/login?callbackUrl=/events/${eventId}`)
      return
    }

    setJoiningWaitlist(true)
    setWaitlistError(null)
    setWaitlistSuccess(null)

    try {
      const res = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId,
          categoryId: selectedCategoryForWaitlist,
        }),
      })

      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.error || 'Failed to join waitlist')
      }

      setWaitlistSuccess(
        'You have successfully joined the waitlist! If a booking is cancelled or released, you will receive an email offer.'
      )
    } catch (err: unknown) {
      setWaitlistError(err instanceof Error ? err.message : 'Failed to join waitlist')
    } finally {
      setJoiningWaitlist(false)
    }
  }

  return (
    <div>
      {/* Total sold-out banner or Waitlist prompt */}
      {totalAvailableSeats === 0 ? (
        <div className="bg-burgundy/10 border border-burgundy/30 p-6 rounded mb-8 flex flex-col md:flex-row items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-xl text-burgundy font-bold">This Event is Currently Sold Out</h3>
            <p className="text-sm text-charcoal-soft">
              Join our priority waitlist. If any seats are released or cancelled, they are automatically offered in FIFO order.
            </p>
          </div>
          <button
            onClick={() => {
              setSelectedCategoryForWaitlist(categories[0]?.id || '')
              setShowWaitlistModal(true)
            }}
            className="btn-primary whitespace-nowrap"
          >
            Join Priority Waitlist
          </button>
        </div>
      ) : (
        <div className="flex justify-end mb-4">
          <button
            onClick={() => {
              setSelectedCategoryForWaitlist(categories[0]?.id || '')
              setShowWaitlistModal(true)
            }}
            className="text-xs uppercase font-bold tracking-wider text-burgundy hover:text-gold transition-colors flex items-center gap-1"
          >
            ✦ Join Waitlist for Sold-Out Categories
          </button>
        </div>
      )}

      <SeatMap 
        eventId={eventId} 
        initialSeatMap={initialSeatMap} 
        onSelectionChange={setSelectedIds} 
      />
      
      <div className="mt-8 flex flex-col sm:flex-row items-center justify-between border-t border-gold-light/30 pt-8 gap-4">
        <div className="text-sm text-burgundy font-semibold">
          {error && <span className="bg-red-100 text-red-800 px-3 py-1.5 rounded">{error}</span>}
        </div>
        <button
          onClick={handleContinue}
          disabled={selectedIds.length === 0 || isHolding}
          className={`btn-primary ${selectedIds.length === 0 || isHolding ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          {isHolding ? 'Securing Seats...' : 'Continue to Checkout'}
        </button>
      </div>

      {/* Waitlist Modal */}
      {showWaitlistModal && (
        <div className="fixed inset-0 bg-charcoal/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-200">
          <div className="card-luxury p-8 max-w-md w-full relative">
            <button
              onClick={() => {
                setShowWaitlistModal(false)
                setWaitlistSuccess(null)
                setWaitlistError(null)
              }}
              className="absolute top-4 right-4 text-charcoal-soft hover:text-burgundy font-bold text-lg"
            >
              ✕
            </button>

            <h3 className="text-2xl font-display text-burgundy mb-2">Join Event Waitlist</h3>
            <p className="text-xs text-charcoal-soft mb-6 font-light">
              Select your desired seat category. When a cancellation occurs, you will be offered the seat with a 15-minute priority claim window.
            </p>

            {waitlistSuccess ? (
              <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 p-4 rounded text-sm mb-6">
                {waitlistSuccess}
              </div>
            ) : (
              <>
                {waitlistError && (
                  <div className="bg-red-50 border border-red-300 text-red-800 p-3 rounded text-xs mb-4">
                    {waitlistError}
                  </div>
                )}

                <div className="mb-6 space-y-3">
                  <label className="block text-xs font-bold uppercase tracking-wider text-charcoal-soft">
                    Select Seat Category:
                  </label>
                  {categories.map((cat) => (
                    <label
                      key={cat.id}
                      className={`flex items-center justify-between p-3 rounded border cursor-pointer transition-all ${
                        selectedCategoryForWaitlist === cat.id
                          ? 'border-burgundy bg-gold-pale/30 ring-1 ring-burgundy'
                          : 'border-gold-light/30 bg-ivory/40 hover:bg-ivory'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="radio"
                          name="waitlistCategory"
                          value={cat.id}
                          checked={selectedCategoryForWaitlist === cat.id}
                          onChange={(e) => setSelectedCategoryForWaitlist(e.target.value)}
                          className="accent-burgundy"
                        />
                        <span className="w-3 h-3 rounded-full" style={{ backgroundColor: cat.color }} />
                        <span className="font-bold text-sm text-burgundy">{cat.name}</span>
                      </div>
                      <span className="text-xs text-charcoal-soft font-semibold">₹{cat.price}</span>
                    </label>
                  ))}
                </div>

                <div className="flex justify-end gap-3">
                  <button
                    onClick={() => setShowWaitlistModal(false)}
                    className="btn-outline text-xs uppercase"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleJoinWaitlist}
                    disabled={joiningWaitlist}
                    className="btn-primary text-xs uppercase"
                  >
                    {joiningWaitlist ? 'Joining...' : 'Confirm Waitlist Spot'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
