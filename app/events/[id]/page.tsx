import { notFound } from 'next/navigation'
import SeatMapWrapper from './SeatMapWrapper'
import type { SeatData } from '@/components/SeatMap'

// In a real app this would call the API route or internal service directly.
// For server components, we fetch from the internal API endpoint if possible, or DB directly.
async function getEventData(id: string) {
  // We use absolute URL for fetch in SSR, but here it's cleaner to just fetch via the server-side API or DB.
  // Since we are in the same Next.js app, we can hit our own route handlers by providing the full URL,
  // or we can import the Prisma client directly. To test the API, let's fetch it if possible.
  
  // Since we don't have the server URL easily available in the build step,
  // we'll fetch from the DB directly in the server component.
  const { prisma } = await import('@/lib/prisma')
  
  const event = await prisma.event.findUnique({
    where: { id },
    include: { venue: true }
  })
  
  if (!event) return null

  // Format data for the SeatMap
  // This replicates what the GET /api/events/:id/seats route does
  const showSeats = await prisma.showSeat.findMany({
    where: { eventId: id },
    include: {
      seat: { include: { category: { select: { id: true, name: true, color: true } } } }
    }
  })

  const eventCategories = await prisma.eventSeatCategory.findMany({
    where: { eventId: id },
    include: { category: { select: { id: true, name: true, color: true, sortOrder: true } } },
    orderBy: { category: { sortOrder: 'asc' } }
  })

  const seatMapData = showSeats.map((ss) => {
    const pricing = eventCategories.find((c) => c.categoryId === ss.seat.categoryId)
    return {
      showSeatId: ss.id,
      status: ss.status,
      row: ss.seat.row,
      number: ss.seat.number,
      label: ss.seat.label,
      category: {
        id: ss.seat.category.id,
        name: ss.seat.category.name,
        color: ss.seat.category.color,
        price: pricing ? parseFloat(pricing.price.toString()) : 0,
      },
    }
  })

  const rows: Record<string, SeatData[]> = {}
  for (const seat of seatMapData) {
    if (!rows[seat.row]) rows[seat.row] = []
    rows[seat.row].push(seat)
  }
  for (const row in rows) {
    rows[row].sort((a, b) => a.number - b.number)
  }

  return { event, seatMap: rows }
}

export default async function EventDetailPage({ params }: { params: { id: string } }) {
  const data = await getEventData(params.id)
  
  if (!data) return notFound()

  const { event, seatMap } = data

  return (
    <div className="max-w-7xl mx-auto px-4 py-12">
      {/* Event Header */}
      <div className="flex flex-col md:flex-row gap-8 mb-12 pb-12 border-b border-gold-light/20">
        <div className="w-full md:w-1/3 aspect-[4/5] relative card-luxury overflow-hidden">
          <img 
            src={event.imageUrl || 'https://images.unsplash.com/photo-1514320291840-2e0a9bf2a9ae?auto=format&fit=crop&w=800&q=80'} 
            alt={event.title}
            className="w-full h-full object-cover"
          />
        </div>
        <div className="flex-1 flex flex-col justify-center">
          <div className="inline-block bg-burgundy text-ivory text-xs font-semibold tracking-wider uppercase px-3 py-1 mb-6 self-start">
            {event.type}
          </div>
          <h1 className="text-4xl md:text-5xl text-burgundy mb-6 leading-tight">{event.title}</h1>
          <p className="text-lg text-charcoal-soft font-light mb-8 max-w-2xl">
            {event.description}
          </p>
          <div className="grid grid-cols-2 gap-8 text-sm">
            <div>
              <p className="text-charcoal-soft uppercase tracking-wider text-xs mb-1 font-semibold">Date & Time</p>
              <p className="font-medium text-charcoal">
                {new Date(event.date).toLocaleDateString('en-IN', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}<br/>
                {new Date(event.date).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
              </p>
            </div>
            <div>
              <p className="text-charcoal-soft uppercase tracking-wider text-xs mb-1 font-semibold">Venue</p>
              <p className="font-medium text-charcoal">
                {event.venue.name}<br/>
                {event.venue.city}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Seat Selection */}
      <div className="mb-8">
        <h2 className="text-3xl text-burgundy mb-2 font-display">Select Your Seats</h2>
        <p className="text-charcoal-soft mb-8">Click on available seats on the map below to add them to your selection.</p>
        
        <SeatMapWrapper eventId={event.id} initialSeatMap={seatMap} />
      </div>
    </div>
  )
}
