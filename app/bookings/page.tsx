import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import Link from 'next/link'
import { redirect } from 'next/navigation'

export default async function BookingsPage() {
  const session = await getServerSession(authOptions)
  
  if (!session?.user) {
    redirect('/auth/login?callbackUrl=/bookings')
  }

  const bookings = await prisma.booking.findMany({
    where: { userId: session.user.id },
    include: {
      event: { include: { venue: true } },
      _count: { select: { bookingSeats: true } }
    },
    orderBy: { createdAt: 'desc' }
  })

  return (
    <div className="max-w-7xl mx-auto px-4 py-12">
      <div className="flex justify-between items-end mb-12 border-b border-gold-light/30 pb-4">
        <h1 className="text-4xl text-burgundy font-display">My Tickets</h1>
      </div>

      {bookings.length === 0 ? (
        <div className="text-center py-20 text-charcoal-soft">
          <p className="mb-6">You don&apos;t have any bookings yet.</p>
          <Link href="/events" className="btn-primary">Browse Events</Link>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
          {bookings.map(booking => (
            <Link href={`/bookings/${booking.id}`} key={booking.id} className="group card-luxury p-6 flex flex-col hover:shadow-lg transition-all relative overflow-hidden">
              {/* Status Indicator */}
              <div className={`absolute top-0 right-0 px-4 py-1 text-[10px] font-bold tracking-wider uppercase ${
                booking.status === 'CONFIRMED' ? 'bg-green-100 text-green-800' :
                booking.status === 'CANCELLED' ? 'bg-red-100 text-red-800' :
                'bg-gray-100 text-gray-800'
              }`}>
                {booking.status}
              </div>

              <div className="flex-1 mt-4">
                <p className="text-[10px] font-semibold tracking-widest uppercase text-gold mb-1">
                  {new Date(booking.event.date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' })}
                </p>
                <h3 className="text-xl text-burgundy mb-4 font-display group-hover:text-gold transition-colors">
                  {booking.event.title}
                </h3>
                
                <div className="text-sm text-charcoal-soft space-y-1">
                  <p>📍 {booking.event.venue.name}</p>
                  <p>🎟 {booking._count.bookingSeats} Ticket{booking._count.bookingSeats > 1 ? 's' : ''}</p>
                  <p className="font-semibold text-charcoal pt-2 mt-2 border-t border-gray-100">
                    Total: ₹{booking.totalAmount.toString()}
                  </p>
                </div>
              </div>

              <div className="mt-6 text-sm font-semibold tracking-wider text-burgundy uppercase flex items-center justify-between">
                View Ticket <span>→</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
