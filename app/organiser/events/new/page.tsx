'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

interface VenueOption {
  id: string
  name: string
  city: string
  seatCategories: Array<{
    id: string
    name: string
    color: string
    sortOrder: number
  }>
  _count: { seats: number }
}

type EventType = 'MOVIE' | 'CONCERT' | 'SPORTS' | 'THEATRE' | 'OTHER'

function initCategoryPrices(venue: VenueOption): Record<string, number> {
  const initial: Record<string, number> = {}
  venue.seatCategories.forEach((cat, idx) => {
    initial[cat.id] = (venue.seatCategories.length - idx) * 750
  })
  return initial
}

export default function NewEventPage() {
  const router = useRouter()
  const [venues, setVenues] = useState<VenueOption[]>([])
  const [loadingVenues, setLoadingVenues] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Form fields
  const [venueId, setVenueId] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [type, setType] = useState<EventType>('CONCERT')
  const [date, setDate] = useState('')
  const [doorTime, setDoorTime] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const [status, setStatus] = useState<'PUBLISHED' | 'DRAFT'>('PUBLISHED')
  const [categoryPrices, setCategoryPrices] = useState<Record<string, number>>({})

  // Load venues on mount
  useEffect(() => {
    async function loadVenues() {
      try {
        const res = await fetch('/api/admin/venues')
        if (res.ok) {
          const data = await res.json()
          setVenues(data.venues || [])
          if (data.venues?.length > 0) {
            setVenueId(data.venues[0].id)
            setCategoryPrices(initCategoryPrices(data.venues[0]))
          }
        }
      } catch (err) {
        console.error('Failed to load venues', err)
      } finally {
        setLoadingVenues(false)
      }
    }
    loadVenues()
  }, [])

  const handleVenueChange = (newVenueId: string) => {
    setVenueId(newVenueId)
    const selected = venues.find((v) => v.id === newVenueId)
    if (selected) {
      setCategoryPrices(initCategoryPrices(selected))
    }
  }

  const handlePriceChange = (catId: string, price: number) => {
    setCategoryPrices((prev) => ({ ...prev, [catId]: price }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)

    try {
      const selectedVenue = venues.find((v) => v.id === venueId)
      if (!selectedVenue) throw new Error('Please select a venue')

      const seatCategories = selectedVenue.seatCategories.map((cat) => ({
        categoryId: cat.id,
        price: categoryPrices[cat.id] ?? 500,
      }))

      const payload = {
        venueId,
        title,
        description: description || undefined,
        type,
        date: new Date(date).toISOString(),
        doorTime: doorTime ? new Date(doorTime).toISOString() : undefined,
        imageUrl: imageUrl || undefined,
        status,
        seatCategories,
      }

      const res = await fetch('/api/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create event')
      }

      router.push(`/organiser/events/${data.event.id}`)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create event')
      setSubmitting(false)
    }
  }

  const currentVenue = venues.find((v) => v.id === venueId)

  return (
    <div className="max-w-5xl mx-auto px-4 py-12">
      <div className="mb-8 border-b border-gold-light/30 pb-4">
        <Link href="/organiser" className="text-xs uppercase tracking-wider text-gold hover:text-burgundy font-bold mb-2 inline-block">
          ← Back to Organiser Hub
        </Link>
        <h1 className="text-4xl text-burgundy font-display">Create New Event Listing</h1>
        <p className="text-charcoal-soft text-sm mt-1 font-light">
          Set up a movie or concert listing with venue selection, show times, and category-tiered pricing.
        </p>
      </div>

      {error && (
        <div className="mb-8 bg-red-100 border border-red-300 text-red-800 p-4 rounded text-sm font-semibold">
          {error}
        </div>
      )}

      {loadingVenues ? (
        <div className="card-luxury p-12 text-center text-charcoal-soft">Loading available venues...</div>
      ) : venues.length === 0 ? (
        <div className="card-luxury p-12 text-center">
          <p className="text-charcoal-soft mb-6">No venues available yet. An admin must create a venue first.</p>
          <Link href="/admin/venues/new" className="btn-primary">
            Create Venue (Admin)
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-8">
          {/* 1. Venue & Event Type */}
          <div className="card-luxury p-8">
            <h2 className="text-2xl font-display text-burgundy mb-6 border-b border-gold-light/20 pb-2">
              1. Venue & Event Classification
            </h2>

            <div className="grid md:grid-cols-2 gap-6">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-charcoal-soft mb-2">
                  Select Venue *
                </label>
                <select
                  value={venueId}
                  onChange={(e) => handleVenueChange(e.target.value)}
                  required
                  className="w-full bg-ivory/50 border border-gold-light/40 px-4 py-3 text-sm rounded focus:outline-none focus:border-burgundy"
                >
                  {venues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.city}) — {v._count.seats} Seats
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-charcoal-soft mb-2">
                  Event Category *
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as EventType)}
                  className="w-full bg-ivory/50 border border-gold-light/40 px-4 py-3 text-sm rounded focus:outline-none focus:border-burgundy"
                >
                  <option value="CONCERT">Concert / Musical</option>
                  <option value="MOVIE">Cinema / Movie</option>
                  <option value="THEATRE">Theatre / Play</option>
                  <option value="SPORTS">Sports Event</option>
                  <option value="OTHER">Other Performance</option>
                </select>
              </div>
            </div>
          </div>

          {/* 2. Details */}
          <div className="card-luxury p-8">
            <h2 className="text-2xl font-display text-burgundy mb-6 border-b border-gold-light/20 pb-2">
              2. Title, Schedule & Artwork
            </h2>

            <div className="grid md:grid-cols-2 gap-6">
              <div className="md:col-span-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-charcoal-soft mb-2">
                  Event Title *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Symphony of the Spheres: Live in Concert"
                  className="w-full bg-ivory/50 border border-gold-light/40 px-4 py-3 text-sm rounded focus:outline-none focus:border-burgundy"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-charcoal-soft mb-2">
                  Show Date & Start Time *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full bg-ivory/50 border border-gold-light/40 px-4 py-3 text-sm rounded focus:outline-none focus:border-burgundy"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-charcoal-soft mb-2">
                  Doors Open Time (Optional)
                </label>
                <input
                  type="datetime-local"
                  value={doorTime}
                  onChange={(e) => setDoorTime(e.target.value)}
                  className="w-full bg-ivory/50 border border-gold-light/40 px-4 py-3 text-sm rounded focus:outline-none focus:border-burgundy"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-charcoal-soft mb-2">
                  Cover Image URL (Optional)
                </label>
                <input
                  type="url"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://images.unsplash.com/photo-..."
                  className="w-full bg-ivory/50 border border-gold-light/40 px-4 py-3 text-sm rounded focus:outline-none focus:border-burgundy"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-charcoal-soft mb-2">
                  Event Description
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Provide details on performers, synopsis, duration, restrictions..."
                  className="w-full bg-ivory/50 border border-gold-light/40 px-4 py-3 text-sm rounded focus:outline-none focus:border-burgundy"
                />
              </div>
            </div>
          </div>

          {/* 3. Category Pricing */}
          <div className="card-luxury p-8">
            <h2 className="text-2xl font-display text-burgundy mb-4 border-b border-gold-light/20 pb-2">
              3. Per-Category Ticket Pricing
            </h2>
            <p className="text-sm text-charcoal-soft mb-6 font-light">
              Set the price for each seat category defined in <strong className="text-burgundy">{currentVenue?.name}</strong>.
            </p>

            <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-6">
              {currentVenue?.seatCategories.map((cat) => (
                <div key={cat.id} className="bg-ivory/60 p-4 rounded border border-gold-light/30 flex flex-col justify-between">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="w-3.5 h-3.5 rounded-full border border-charcoal/20" style={{ backgroundColor: cat.color }} />
                    <span className="font-bold text-sm text-burgundy">{cat.name}</span>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-charcoal-soft mb-1">
                      Price per Seat (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="50"
                      required
                      value={categoryPrices[cat.id] ?? ''}
                      onChange={(e) => handlePriceChange(cat.id, parseFloat(e.target.value) || 0)}
                      className="w-full bg-white border border-gold-light/40 px-3 py-2 text-base font-bold text-burgundy rounded focus:outline-none"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 4. Publication Status & Submit */}
          <div className="flex items-center justify-between card-luxury p-6">
            <div className="flex items-center gap-4">
              <label className="text-xs font-bold uppercase tracking-wider text-charcoal-soft">Status:</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'PUBLISHED' | 'DRAFT')}
                className="bg-ivory border border-gold-light/40 px-3 py-1.5 text-xs font-bold rounded text-burgundy"
              >
                <option value="PUBLISHED">Published (Available for booking)</option>
                <option value="DRAFT">Draft (Hidden from public)</option>
              </select>
            </div>

            <div className="flex gap-4">
              <Link href="/organiser" className="btn-outline">
                Cancel
              </Link>
              <button type="submit" disabled={submitting} className="btn-primary">
                {submitting ? 'Publishing Event...' : 'Publish Event Listing'}
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  )
}
