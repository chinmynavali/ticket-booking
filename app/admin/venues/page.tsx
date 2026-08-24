import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import Link from 'next/link'
import { redirect } from 'next/navigation'

export default async function AdminVenuesPage() {
  const session = await getServerSession(authOptions)

  if (!session?.user || session.user.role !== 'ADMIN') {
    redirect('/auth/login?callbackUrl=/admin/venues')
  }

  const venues = await prisma.venue.findMany({
    include: {
      seatCategories: { orderBy: { sortOrder: 'asc' } },
      _count: { select: { seats: true, events: true } },
    },
    orderBy: { name: 'asc' },
  })

  return (
    <div className="max-w-7xl mx-auto px-4 py-12">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end mb-12 border-b border-gold-light/30 pb-6 gap-4">
        <div>
          <Link href="/admin" className="text-xs uppercase tracking-wider text-gold hover:text-burgundy font-bold mb-2 inline-block">
            ← Back to Admin Dashboard
          </Link>
          <h1 className="text-4xl text-burgundy font-display">Manage Venues</h1>
        </div>
        <Link href="/admin/venues/new" className="btn-primary">
          + Add New Venue
        </Link>
      </div>

      {venues.length === 0 ? (
        <div className="card-luxury p-12 text-center">
          <p className="text-charcoal-soft mb-6">No venues found. Create your first venue to get started.</p>
          <Link href="/admin/venues/new" className="btn-primary">
            Create Venue
          </Link>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
          {venues.map((venue) => (
            <div key={venue.id} className="card-luxury overflow-hidden flex flex-col justify-between">
              {venue.imageUrl && (
                <div className="h-48 overflow-hidden relative">
                  <img
                    src={venue.imageUrl}
                    alt={venue.name}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-3 right-3 bg-ivory/95 px-2.5 py-1 text-[11px] font-bold text-burgundy border border-gold-light/50">
                    {venue._count.seats} Total Seats
                  </div>
                </div>
              )}

              <div className="p-6 flex-1 flex flex-col">
                <h3 className="text-2xl font-display text-burgundy mb-1">{venue.name}</h3>
                <p className="text-xs text-charcoal-soft font-medium mb-3">📍 {venue.address}, {venue.city}</p>
                {venue.description && (
                  <p className="text-sm text-charcoal-soft line-clamp-2 mb-4 font-light">
                    {venue.description}
                  </p>
                )}

                <div className="mt-auto pt-4 border-t border-gold-light/20">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-charcoal-soft mb-2">
                    Seat Categories ({venue.seatCategories.length})
                  </p>
                  <div className="flex flex-wrap gap-2 mb-4">
                    {venue.seatCategories.map((cat) => (
                      <span
                        key={cat.id}
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold bg-ivory border"
                        style={{ borderColor: cat.color }}
                      >
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: cat.color }} />
                        {cat.name}
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-xs text-charcoal-soft font-semibold pt-2 border-t border-gray-100">
                    <span>{venue._count.events} Event{venue._count.events === 1 ? '' : 's'} Hosted</span>
                    <Link
                      href={`/organiser/events/new`}
                      className="text-burgundy hover:text-gold uppercase tracking-wider font-bold"
                    >
                      Host Event →
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
