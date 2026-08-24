import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import Link from 'next/link'
import { redirect } from 'next/navigation'

export default async function AdminDashboardPage() {
  const session = await getServerSession(authOptions)

  if (!session?.user || session.user.role !== 'ADMIN') {
    redirect('/auth/login?callbackUrl=/admin')
  }

  const [venueCount, eventCount, bookingCount, totalRevenueResult, recentBookings] = await Promise.all([
    prisma.venue.count(),
    prisma.event.count(),
    prisma.booking.count({ where: { status: 'CONFIRMED' } }),
    prisma.booking.aggregate({
      where: { status: 'CONFIRMED' },
      _sum: { totalAmount: true },
    }),
    prisma.booking.findMany({
      where: { status: 'CONFIRMED' },
      take: 5,
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { name: true, email: true } },
        event: { select: { title: true, date: true } },
        _count: { select: { bookingSeats: true } },
      },
    }),
  ])

  const totalRevenue = totalRevenueResult._sum.totalAmount?.toString() ?? '0'

  return (
    <div className="max-w-7xl mx-auto px-4 py-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end mb-12 border-b border-gold-light/30 pb-6 gap-4">
        <div>
          <div className="inline-block bg-purple-100 text-purple-900 border border-purple-300 text-xs font-bold uppercase tracking-wider px-3 py-1 mb-2">
            Administrator Control
          </div>
          <h1 className="text-4xl text-burgundy font-display">System Administration</h1>
        </div>
        <div className="flex gap-4">
          <Link href="/admin/venues/new" className="btn-primary">
            + New Venue
          </Link>
          <Link href="/admin/venues" className="btn-outline">
            Manage Venues
          </Link>
        </div>
      </div>

      {/* Metrics Cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
        <div className="card-luxury p-6 border-t-4 border-burgundy">
          <p className="text-xs uppercase font-bold tracking-widest text-charcoal-soft mb-1">Total Venues</p>
          <p className="text-3xl font-display text-burgundy font-bold">{venueCount}</p>
          <Link href="/admin/venues" className="text-xs text-gold hover:text-burgundy mt-4 inline-block font-semibold">
            View all venues →
          </Link>
        </div>

        <div className="card-luxury p-6 border-t-4 border-gold">
          <p className="text-xs uppercase font-bold tracking-widest text-charcoal-soft mb-1">Active Events</p>
          <p className="text-3xl font-display text-gold font-bold">{eventCount}</p>
          <Link href="/events" className="text-xs text-gold hover:text-burgundy mt-4 inline-block font-semibold">
            Browse public listings →
          </Link>
        </div>

        <div className="card-luxury p-6 border-t-4 border-emerald-600">
          <p className="text-xs uppercase font-bold tracking-widest text-charcoal-soft mb-1">Confirmed Bookings</p>
          <p className="text-3xl font-display text-emerald-800 font-bold">{bookingCount}</p>
          <span className="text-xs text-charcoal-soft mt-4 inline-block">Across all events</span>
        </div>

        <div className="card-luxury p-6 border-t-4 border-purple-700">
          <p className="text-xs uppercase font-bold tracking-widest text-charcoal-soft mb-1">Total Revenue</p>
          <p className="text-3xl font-display text-purple-900 font-bold">₹{totalRevenue}</p>
          <span className="text-xs text-charcoal-soft mt-4 inline-block">Gross platform volume</span>
        </div>
      </div>

      {/* Recent Activity */}
      <div className="grid lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 card-luxury p-8">
          <div className="flex justify-between items-center mb-6 border-b border-gold-light/20 pb-4">
            <h2 className="text-2xl font-display text-burgundy">Recent Platform Bookings</h2>
          </div>

          {recentBookings.length === 0 ? (
            <p className="text-charcoal-soft text-sm py-8 text-center">No bookings recorded yet.</p>
          ) : (
            <div className="divide-y divide-gray-100">
              {recentBookings.map((b) => (
                <div key={b.id} className="py-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-semibold text-burgundy">{b.event.title}</p>
                    <p className="text-xs text-charcoal-soft">
                      By {b.user.name} ({b.user.email}) • {b._count.bookingSeats} seat{b._count.bookingSeats > 1 ? 's' : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-burgundy">₹{b.totalAmount.toString()}</p>
                    <p className="text-[10px] text-charcoal-soft font-mono">REF: {b.reference}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Quick Actions Panel */}
        <div className="card-luxury p-8">
          <h2 className="text-2xl font-display text-burgundy mb-6 border-b border-gold-light/20 pb-4">
            Quick Actions
          </h2>
          <div className="space-y-4">
            <Link
              href="/admin/venues/new"
              className="block p-4 bg-ivory/60 hover:bg-gold-pale/30 border border-gold-light/30 rounded transition-all"
            >
              <p className="font-bold text-burgundy text-sm">Create New Venue</p>
              <p className="text-xs text-charcoal-soft mt-1">Configure layout, seat rows, and categories</p>
            </Link>

            <Link
              href="/organiser/events/new"
              className="block p-4 bg-ivory/60 hover:bg-gold-pale/30 border border-gold-light/30 rounded transition-all"
            >
              <p className="font-bold text-burgundy text-sm">Publish New Event</p>
              <p className="text-xs text-charcoal-soft mt-1">Set up movie or concert listings with tiered pricing</p>
            </Link>

            <Link
              href="/organiser"
              className="block p-4 bg-ivory/60 hover:bg-gold-pale/30 border border-gold-light/30 rounded transition-all"
            >
              <p className="font-bold text-burgundy text-sm">Organiser Hub</p>
              <p className="text-xs text-charcoal-soft mt-1">View revenue analytics and attendance per event</p>
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
