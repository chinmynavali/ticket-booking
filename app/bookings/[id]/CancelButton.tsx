'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function CancelButton({ bookingId }: { bookingId: string }) {
  const router = useRouter()
  const [isCancelling, setIsCancelling] = useState(false)
  const [confirm, setConfirm] = useState(false)

  const handleCancel = async () => {
    setIsCancelling(true)
    try {
      const res = await fetch(`/api/bookings/${bookingId}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      if (!res.ok) throw new Error('Failed to cancel')
      router.refresh()
    } catch (error) {
      console.error(error)
      setIsCancelling(false)
      setConfirm(false)
      alert('Could not cancel booking. Please try again.')
    }
  }

  if (confirm) {
    return (
      <div className="flex flex-col items-center gap-3">
        <p className="text-sm font-semibold text-burgundy">Are you sure? This cannot be undone.</p>
        <div className="flex gap-4">
          <button 
            onClick={() => setConfirm(false)} 
            disabled={isCancelling}
            className="px-4 py-2 border border-gray-300 rounded text-sm hover:bg-gray-50"
          >
            No, keep tickets
          </button>
          <button 
            onClick={handleCancel}
            disabled={isCancelling}
            className="px-4 py-2 bg-red-600 text-white rounded text-sm font-semibold hover:bg-red-700 disabled:opacity-50"
          >
            {isCancelling ? 'Cancelling...' : 'Yes, cancel booking'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <button 
      onClick={() => setConfirm(true)}
      className="text-sm text-red-600 hover:text-red-800 underline underline-offset-4 font-medium transition-colors"
    >
      Cancel Booking & Refund
    </button>
  )
}
