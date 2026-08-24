import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import Link from 'next/link'
import { redirect } from 'next/navigation'

export default async function OrganiserDashboardPage() {
  const session = await getServerSession(authOptions)

  if (!session?.user || (session.user.role !== 'ORGANISER' && session.user.role !== 'ADMIN')) {
    redirect('/auth/login?callbackUrl=/organiser')
  }

  const events = await prisma.event.findMany({
    where: session.user.role === 'ADMIN' ? {} : { organiserId: session.user.id },
    include: {
      venue: { select: { id: true, name: true, city: true } },
      bookings: {
        where: { status: 'CONFIRMED' },
        include: { _count: { select: { bookingSeats: true } } },
      },
      _count: {
        select: {
          showSeats: true,
          waitlistEntries: { where: { status: 'WAITING' } },
        },
      },
    },
    orderBy: { date: 'asc' },
  })

  // Aggregate metrics
  let totalRevenue = 0
  let totalTicketsSold = 0
  events.forEach((ev) => {
    ev.bookings.forEach((b) => {
      totalRevenue += parseFloat(b.totalAmount.toString())
      totalTicketsSold += b._count.bookingSeats
    })
  })

  return (
    <div className="max-w-7xl mx-auto px-4 py-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end mb-12 border-b border-gold-light/30 pb-6 gap-4">
        <div>
          <div className="inline-block bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold uppercase tracking-wider px-3 py-1 mb-2">
            Organiser Portal
          </div>
          <h1 className="text-4xl text-burgundy font-display">Event Management & Revenue</h1>
        </div>
        <Link href="/organiser/events/new" className="btn-primary">
          + Create New Event
        </Link>
      </div>

      {/* Aggregate Stats */}
      <div className="grid sm:grid-cols-3 gap-6 mb-12">
        <div className="card-luxury p-6 border-t-4 border-burgundy">
          <p className="text-xs uppercase font-bold tracking-widest text-charcoal-soft mb-1">Total Revenue</p>
          <p className="text-3xl font-display text-burgundy font-bold">₹{totalRevenue.toLocaleString('en-IN')}</p>
          <span className="text-xs text-charcoal-soft mt-3 inline-block">Across all your listings</span>
        </div>

        <div className="card-luxury p-6 border-t-4 border-gold">
          <p className="text-xs uppercase font-bold tracking-widest text-charcoal-soft mb-1">Tickets Sold</p>
          <p className="text-3xl font-display text-gold font-bold">{totalTicketsSold}</p>
          <span className="text-xs text-charcoal-soft mt-3 inline-block">Confirmed attendees</span>
        </div>

        <div className="card-luxury p-6 border-t-4 border-emerald-600">
          <p className="text-xs uppercase font-bold tracking-widest text-charcoal-soft mb-1">Active Events</p>
          <p className="text-3xl font-display text-emerald-800 font-bold">{events.length}</p>
          <span className="text-xs text-charcoal-soft mt-3 inline-block">Published & draft events</span>
        </div>
      </div>

      {/* Event Listings Table / Cards */}
      <div className="card-luxury p-8">
        <div className="flex justify-between items-center mb-6 border-b border-gold-light/20 pb-4">
          <h2 className="text-2xl font-display text-burgundy">Your Events</h2>
          <span className="text-xs text-charcoal-soft font-semibold">{events.length} Total</span>
        </div>

        {events.length === 0 ? (
          <div className="text-center py-16 text-charcoal-soft">
            <p className="mb-4">You haven&apos;t created any events yet.</p>
            <Link href="/organiser/events/new" className="btn-primary">
              Create Your First Event
            </Link>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {events.map((event) => {
              const eventRevenue = event.bookings.reduce(
                (sum, b) => sum + parseFloat(b.totalAmount.toString()),
                0
              )
              const eventTickets = event.bookings.reduce(
                (sum, b) => sum + b._count.bookingSeats,
                0
              )
              const capacityPercent =
                event.totalSeats > 0 ? Math.round((eventTickets / event.totalSeats) * 100) : 0

              return (
                <div
                  key={event.id}
                  className="card-luxury p-6 flex flex-col justify-between hover:shadow-md transition-all border border-gold-light/40"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 bg-ivory border border-gold-light/50 text-burgundy">
                        {event.type}
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${
                          event.status === 'PUBLISHED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-gray-100 text-gray-800'
                        }`}
                      >
                        {event.status}
                      </span>
                    </div>

                    <h3 className="text-xl font-display text-burgundy font-bold mb-1 line-clamp-1">
                      {event.title}
                    </h3>
                    <p className="text-xs text-charcoal-soft mb-4">
                      📍 {event.venue.name} • {new Date(event.date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </p>

                    {/* Progress Bar */}
                    <div className="mb-4">
                      <div className="flex justify-between text-xs font-semibold mb-1">
                        <span className="text-charcoal-soft">Capacity Sold</span>
                        <span className="text-burgundy">{capacityPercent}% ({eventTickets}/{event.totalSeats})</span>
                      </div>
                      <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                        <div
                          className="bg-burgundy h-full rounded-full transition-all"
                          style={{ width: `${Math.min(100, capacityPercent)}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs py-3 border-t border-b border-gold-light/20 mb-4">
                      <div>
                        <p className="text-charcoal-soft text-[10px] uppercase font-bold">Revenue</p>
                        <p className="text-sm font-bold text-burgundy">₹{eventRevenue.toLocaleString('en-IN')}</p>
                      </div>
                      <div>
                        <p className="text-charcoal-soft text-[10px] uppercase font-bold">Waitlist Queue</p>
                        <p className="text-sm font-bold text-charcoal">{event._count.waitlistEntries} in line</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2">
                    <Link
                      href={`/events/${event.id}`}
                      className="text-xs font-bold text-charcoal-soft hover:text-burgundy"
                    >
                      Public Page ↗
                    </Link>
                    <Link
                      href={`/organiser/events/${event.id}`}
                      className="text-xs font-bold text-burgundy hover:text-gold uppercase tracking-wider"
                    >
                      View Summary →
                    </Link>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
