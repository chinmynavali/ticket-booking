'use client'

import { useEffect, useState, useMemo } from 'react'
import Link from 'next/link'

interface EventItem {
  id: string
  title: string
  description?: string
  type: string
  date: string
  imageUrl?: string
  venue: { id: string; name: string; city: string }
  eventSeatCategories: Array<{
    price: number
    category: { id: string; name: string; color: string }
  }>
  availableSeats: number
}

const CATEGORIES = ['ALL', 'CONCERT', 'MOVIE', 'THEATRE', 'SPORTS']

export default function EventsPage() {
  const [events, setEvents] = useState<EventItem[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedType, setSelectedType] = useState('ALL')
  const [searchQuery, setSearchQuery] = useState('')

  useEffect(() => {
    async function loadEvents() {
      try {
        const res = await fetch('/api/events?limit=50')
        if (res.ok) {
          const data = await res.json()
          setEvents(data.events || [])
        }
      } catch (err) {
        console.error('Failed to load events', err)
      } finally {
        setLoading(false)
      }
    }
    loadEvents()
  }, [])

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      const matchesType = selectedType === 'ALL' || ev.type === selectedType
      const q = searchQuery.toLowerCase().trim()
      const matchesSearch =
        !q ||
        ev.title.toLowerCase().includes(q) ||
        ev.venue.name.toLowerCase().includes(q) ||
        ev.venue.city.toLowerCase().includes(q) ||
        (ev.description && ev.description.toLowerCase().includes(q))
      return matchesType && matchesSearch
    })
  }, [events, selectedType, searchQuery])

  return (
    <div className="max-w-7xl mx-auto px-4 py-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-8 border-b border-gold-light/30 pb-6 gap-4">
        <div>
          <p className="text-xs uppercase tracking-widest text-gold font-bold mb-1">Stagecraft Box Office</p>
          <h1 className="text-4xl md:text-5xl text-burgundy font-display">Calendar of Events</h1>
        </div>
        <p className="text-sm text-charcoal-soft font-light">
          Showing {filteredEvents.length} upcoming performance{filteredEvents.length === 1 ? '' : 's'}
        </p>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-4 mb-10 card-luxury p-4">
        {/* Category Pills */}
        <div className="flex flex-wrap gap-2 w-full md:w-auto">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedType(cat)}
              className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-sm transition-all ${
                selectedType === cat
                  ? 'bg-burgundy text-gold-pale shadow-xs'
                  : 'bg-ivory/80 text-charcoal-soft hover:bg-gold-pale/30 border border-gold-light/30'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Search Input */}
        <div className="w-full md:w-72">
          <input
            type="text"
            placeholder="Search events, venues, cities..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-ivory/50 border border-gold-light/40 px-3 py-2 text-xs rounded focus:outline-none focus:border-burgundy"
          />
        </div>
      </div>

      {/* Listings */}
      {loading ? (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="card-luxury h-96 animate-pulse bg-charcoal/5" />
          ))}
        </div>
      ) : filteredEvents.length === 0 ? (
        <div className="card-luxury p-16 text-center text-charcoal-soft">
          <p className="text-lg font-display text-burgundy mb-2">No performances match your selection.</p>
          <p className="text-sm mb-6">Try clearing your search query or selecting a different category filter.</p>
          <button
            onClick={() => {
              setSelectedType('ALL')
              setSearchQuery('')
            }}
            className="btn-outline text-xs uppercase font-bold"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
          {filteredEvents.map((event) => {
            const minPrice =
              event.eventSeatCategories?.length > 0
                ? Math.min(...event.eventSeatCategories.map((c) => parseFloat(c.price.toString())))
                : null

            return (
              <Link
                href={`/events/${event.id}`}
                key={event.id}
                className="group card-luxury overflow-hidden flex flex-col h-full hover:shadow-xl transition-all duration-300 border border-gold-light/40 relative"
              >
                <div className="relative h-64 overflow-hidden bg-charcoal">
                  <div className="absolute inset-0 bg-black/20 group-hover:bg-transparent transition-all z-10" />
                  <img
                    src={
                      event.imageUrl ||
                      'https://images.unsplash.com/photo-1507676184212-d0330a15233c?auto=format&fit=crop&w=800&q=80'
                    }
                    alt={event.title}
                    className="w-full h-full object-cover transform group-hover:scale-105 transition-transform duration-700"
                  />
                  <div className="absolute top-4 right-4 z-20 bg-ivory/95 px-3 py-1 text-[11px] font-bold tracking-wider text-burgundy border border-gold-light/50 shadow-sm uppercase">
                    {event.type}
                  </div>

                  {event.availableSeats === 0 && (
                    <div className="absolute inset-0 bg-burgundy/80 z-20 flex items-center justify-center">
                      <span className="text-ivory font-display text-xl font-bold tracking-wider uppercase border-2 border-gold px-4 py-1">
                        Sold Out — Join Waitlist
                      </span>
                    </div>
                  )}
                </div>

                <div className="p-6 flex-1 flex flex-col">
                  <p className="text-xs font-semibold tracking-widest uppercase text-gold mb-1">
                    {new Date(event.date).toLocaleDateString('en-IN', {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </p>
                  <h3 className="text-xl font-display text-burgundy mb-2 group-hover:text-gold transition-colors line-clamp-1">
                    {event.title}
                  </h3>
                  
                  {event.description && (
                    <p className="text-xs text-charcoal-soft line-clamp-2 mb-4 font-light">
                      {event.description}
                    </p>
                  )}

                  <div className="mt-auto pt-4 border-t border-gold-light/20 flex items-center justify-between">
                    <div>
                      <p className="text-xs text-charcoal-soft font-medium">📍 {event.venue.name}</p>
                      <p className="text-[10px] text-charcoal-soft">
                        {event.availableSeats > 0 ? (
                          <span className="text-emerald-700 font-bold">{event.availableSeats} Seats Available</span>
                        ) : (
                          <span className="text-burgundy font-bold">Waitlist Open</span>
                        )}
                      </p>
                    </div>

                    <div className="text-right">
                      {minPrice !== null && (
                        <p className="text-sm font-bold text-burgundy">
                          <span className="text-[10px] text-charcoal-soft uppercase font-normal">from </span>
                          ₹{minPrice}
                        </p>
                      )}
                      <span className="text-xs font-bold text-burgundy group-hover:text-gold uppercase tracking-wider">
                        Select Seats →
                      </span>
                    </div>
                  </div>
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
