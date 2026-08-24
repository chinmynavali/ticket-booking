import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function OrganiserEventSummaryPage({ params }: PageProps) {
  const session = await getServerSession(authOptions)

  if (!session?.user || (session.user.role !== 'ORGANISER' && session.user.role !== 'ADMIN')) {
    redirect('/auth/login?callbackUrl=/organiser')
  }

  const { id } = await params

  const event = await prisma.event.findUnique({
    where: { id },
    include: {
      venue: {
        include: {
          seatCategories: { orderBy: { sortOrder: 'asc' } },
        },
      },
      eventSeatCategories: {
        include: { category: true },
        orderBy: { price: 'asc' },
      },
    },
  })

  if (!event) notFound()
  if (session.user.role !== 'ADMIN' && event.organiserId !== session.user.id) {
    redirect('/organiser')
  }

  // Aggregate confirmed bookings
  const confirmedBookings = await prisma.booking.findMany({
    where: { eventId: id, status: 'CONFIRMED' },
    include: {
      user: { select: { id: true, name: true, email: true } },
      bookingSeats: {
        include: {
          showSeat: {
            include: {
              seat: { include: { category: true } },
            },
          },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  })

  const totalRevenue = confirmedBookings.reduce(
    (sum, b) => sum + parseFloat(b.totalAmount.toString()),
    0
  )

  const totalTicketsSold = confirmedBookings.reduce(
    (sum, b) => sum + b.bookingSeats.length,
    0
  )

  // Seat status counts
  const seatCounts = await prisma.showSeat.groupBy({
    by: ['status'],
    where: { eventId: id },
    _count: { status: true },
  })

  const seatStatus = {
    AVAILABLE: 0,
    HELD: 0,
    BOOKED: 0,
  }
  seatCounts.forEach((sc) => {
    seatStatus[sc.status as keyof typeof seatStatus] = sc._count.status
  })

  // Category breakdown
  const categoryBreakdown = event.eventSeatCategories.map((esc) => {
    const soldSeats = confirmedBookings
      .flatMap((b) => b.bookingSeats)
      .filter((bs) => bs.showSeat.seat.categoryId === esc.categoryId)

    const soldCount = soldSeats.length
    const price = parseFloat(esc.price.toString())
    const revenue = soldCount * price

    return {
      categoryId: esc.categoryId,
      categoryName: esc.category.name,
      color: esc.category.color,
      price,
      soldCount,
      revenue,
    }
  })

  // Waitlist breakdown
  const waitlistStats = await prisma.waitlistEntry.groupBy({
    by: ['categoryId', 'status'],
    where: { eventId: id },
    _count: { status: true },
  })

  const waitlistCounts: Record<string, number> = {}
  waitlistStats.forEach((ws) => {
    if (ws.status === 'WAITING') {
      waitlistCounts[ws.categoryId] = (waitlistCounts[ws.categoryId] || 0) + ws._count.status
    }
  })

  const totalWaiting = Object.values(waitlistCounts).reduce((a, b) => a + b, 0)
  const occupancyPercent = event.totalSeats > 0 ? Math.round((totalTicketsSold / event.totalSeats) * 100) : 0

  return (
    <div className="max-w-7xl mx-auto px-4 py-12">
      {/* Navigation Breadcrumb & Actions */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end mb-8 border-b border-gold-light/30 pb-6 gap-4">
        <div>
          <Link href="/organiser" className="text-xs uppercase tracking-wider text-gold hover:text-burgundy font-bold mb-2 inline-block">
            ← Back to Organiser Hub
          </Link>
          <div className="flex items-center gap-3">
            <h1 className="text-4xl text-burgundy font-display">{event.title}</h1>
            <span
              className={`text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded ${
                event.status === 'PUBLISHED'
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                  : 'bg-gray-100 text-gray-800'
              }`}
            >
              {event.status}
            </span>
          </div>
          <p className="text-sm text-charcoal-soft mt-1">
            📍 {event.venue.name} • {new Date(event.date).toLocaleString('en-IN', { dateStyle: 'full', timeStyle: 'short' })}
          </p>
        </div>

        <div className="flex gap-3">
          <Link href={`/events/${event.id}`} className="btn-outline text-xs uppercase tracking-wider">
            Public Seat Map ↗
          </Link>
        </div>
      </div>

      {/* Revenue & Key Performance Metrics */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
        <div className="card-luxury p-6 border-t-4 border-burgundy">
          <p className="text-xs uppercase font-bold tracking-widest text-charcoal-soft mb-1">Total Revenue</p>
          <p className="text-3xl font-display text-burgundy font-bold">₹{totalRevenue.toLocaleString('en-IN')}</p>
          <span className="text-xs text-charcoal-soft mt-3 inline-block">Gross ticket receipts</span>
        </div>

        <div className="card-luxury p-6 border-t-4 border-gold">
          <p className="text-xs uppercase font-bold tracking-widest text-charcoal-soft mb-1">Tickets Sold</p>
          <p className="text-3xl font-display text-gold font-bold">{totalTicketsSold} <span className="text-base text-charcoal-soft font-normal">/ {event.totalSeats}</span></p>
          <span className="text-xs text-charcoal-soft mt-3 inline-block">{occupancyPercent}% capacity reached</span>
        </div>

        <div className="card-luxury p-6 border-t-4 border-emerald-600">
          <p className="text-xs uppercase font-bold tracking-widest text-charcoal-soft mb-1">Available Seats</p>
          <p className="text-3xl font-display text-emerald-800 font-bold">{seatStatus.AVAILABLE}</p>
          <span className="text-xs text-charcoal-soft mt-3 inline-block">{seatStatus.HELD} currently on hold</span>
        </div>

        <div className="card-luxury p-6 border-t-4 border-purple-700">
          <p className="text-xs uppercase font-bold tracking-widest text-charcoal-soft mb-1">Waitlist Demand</p>
          <p className="text-3xl font-display text-purple-900 font-bold">{totalWaiting}</p>
          <span className="text-xs text-charcoal-soft mt-3 inline-block">Customers in FIFO queue</span>
        </div>
      </div>

      {/* Category Breakdown & Waitlist Queue */}
      <div className="grid lg:grid-cols-3 gap-8 mb-12">
        {/* Category Financial Breakdown */}
        <div className="lg:col-span-2 card-luxury p-8">
          <h2 className="text-2xl font-display text-burgundy mb-6 border-b border-gold-light/20 pb-4">
            Category Breakdown & Revenue
          </h2>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-gold-light/20 text-xs uppercase tracking-wider text-charcoal-soft">
                  <th className="pb-3 font-bold">Category</th>
                  <th className="pb-3 font-bold">Price</th>
                  <th className="pb-3 font-bold">Seats Sold</th>
                  <th className="pb-3 font-bold text-right">Revenue Generated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {categoryBreakdown.map((cat) => (
                  <tr key={cat.categoryId} className="hover:bg-ivory/30 transition-colors">
                    <td className="py-4 flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full" style={{ backgroundColor: cat.color }} />
                      <span className="font-bold text-burgundy">{cat.categoryName}</span>
                    </td>
                    <td className="py-4 font-semibold text-charcoal">₹{cat.price}</td>
                    <td className="py-4 font-medium text-charcoal">{cat.soldCount} tickets</td>
                    <td className="py-4 font-bold text-burgundy text-right">₹{cat.revenue.toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Waitlist Queue Demand */}
        <div className="card-luxury p-8 flex flex-col">
          <h2 className="text-2xl font-display text-burgundy mb-4 border-b border-gold-light/20 pb-2">
            Waitlist Queue
          </h2>
          <p className="text-xs text-charcoal-soft mb-6 font-light">
            When cancellations occur, seats are automatically reallocated to waiting customers in order.
          </p>

          <div className="space-y-4 flex-1">
            {event.venue.seatCategories.map((cat) => {
              const waitingCount = waitlistCounts[cat.id] || 0
              return (
                <div key={cat.id} className="p-3 bg-ivory/60 border border-gold-light/30 rounded flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cat.color }} />
                    <span className="text-sm font-semibold text-charcoal">{cat.name}</span>
                  </div>
                  <span className={`text-xs font-bold px-2 py-0.5 rounded ${waitingCount > 0 ? 'bg-amber-100 text-amber-900 border border-amber-300' : 'bg-gray-100 text-gray-600'}`}>
                    {waitingCount} Waiting
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Confirmed Bookings List */}
      <div className="card-luxury p-8">
        <div className="flex justify-between items-center mb-6 border-b border-gold-light/20 pb-4">
          <h2 className="text-2xl font-display text-burgundy">Confirmed Attendees & Bookings</h2>
          <span className="text-xs text-charcoal-soft font-semibold">{confirmedBookings.length} Total Orders</span>
        </div>

        {confirmedBookings.length === 0 ? (
          <p className="text-charcoal-soft text-sm py-8 text-center">No bookings have been made yet for this event.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-gold-light/20 text-xs uppercase tracking-wider text-charcoal-soft">
                  <th className="pb-3 font-bold">Customer</th>
                  <th className="pb-3 font-bold">Booking Ref</th>
                  <th className="pb-3 font-bold">Seats</th>
                  <th className="pb-3 font-bold">Amount</th>
                  <th className="pb-3 font-bold text-right">Date Booked</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {confirmedBookings.map((booking) => (
                  <tr key={booking.id} className="hover:bg-ivory/30 transition-colors">
                    <td className="py-4">
                      <p className="font-semibold text-burgundy">{booking.user.name}</p>
                      <p className="text-xs text-charcoal-soft">{booking.user.email}</p>
                    </td>
                    <td className="py-4 font-mono text-xs font-bold text-charcoal">{booking.reference}</td>
                    <td className="py-4">
                      <div className="flex flex-wrap gap-1">
                        {booking.bookingSeats.map((bs) => (
                          <span key={bs.id} className="bg-ivory px-2 py-0.5 text-xs font-bold border border-gold-light/30 text-burgundy rounded-xs">
                            {bs.showSeat.seat.label}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-4 font-bold text-burgundy">₹{booking.totalAmount.toString()}</td>
                    <td className="py-4 text-xs text-charcoal-soft text-right">
                      {new Date(booking.createdAt).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
