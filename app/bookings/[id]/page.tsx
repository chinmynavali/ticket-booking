import { notFound } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import Link from 'next/link'

export default async function BookingDetailPage({ params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions)
  if (!session?.user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Link href="/auth/login" className="btn-primary">Please Sign In</Link>
      </div>
    )
  }

  const booking = await prisma.booking.findUnique({
    where: { id: params.id },
    include: {
      event: { include: { venue: true } },
      bookingSeats: { include: { showSeat: { include: { seat: { include: { category: true } } } } } }
    }
  })

  if (!booking || (booking.userId !== session.user.id && session.user.role !== 'ADMIN')) {
    notFound()
  }

  const seats = booking.bookingSeats.map(bs => bs.showSeat.seat)

  return (
    <div className="max-w-3xl mx-auto px-4 py-12">
      <div className="flex justify-between items-end mb-8 border-b border-gold-light/30 pb-4">
        <h1 className="font-display text-4xl text-burgundy">Your Ticket</h1>
        <div className={`px-4 py-1 text-sm font-semibold tracking-wider uppercase border ${
          booking.status === 'CONFIRMED' ? 'bg-green-100 text-green-800 border-green-300' :
          booking.status === 'CANCELLED' ? 'bg-red-100 text-red-800 border-red-300' :
          'bg-gray-100 text-gray-800 border-gray-300'
        }`}>
          {booking.status}
        </div>
      </div>

      <div className="card-luxury p-0 overflow-hidden relative">
        {/* Ticket styling motif */}
        <div className="absolute left-0 top-1/2 -translate-y-1/2 w-6 h-6 bg-ivory rounded-full -ml-3 border-r border-gold-light/30"></div>
        <div className="absolute right-0 top-1/2 -translate-y-1/2 w-6 h-6 bg-ivory rounded-full -mr-3 border-l border-gold-light/30"></div>
        
        <div className="flex flex-col md:flex-row">
          {/* Main Info */}
          <div className="flex-1 p-8 border-b md:border-b-0 md:border-r border-dashed border-gold-light/50">
            <p className="text-xs font-semibold tracking-widest uppercase text-gold mb-2">Stagecraft Presents</p>
            <h2 className="text-3xl font-display text-burgundy mb-6">{booking.event.title}</h2>
            
            <div className="grid grid-cols-2 gap-6 mb-8">
              <div>
                <p className="text-charcoal-soft uppercase tracking-wider text-[10px] font-semibold mb-1">Date</p>
                <p className="font-medium">{new Date(booking.event.date).toLocaleDateString('en-IN', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
              </div>
              <div>
                <p className="text-charcoal-soft uppercase tracking-wider text-[10px] font-semibold mb-1">Time</p>
                <p className="font-medium">{new Date(booking.event.date).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</p>
              </div>
              <div className="col-span-2">
                <p className="text-charcoal-soft uppercase tracking-wider text-[10px] font-semibold mb-1">Venue</p>
                <p className="font-medium">{booking.event.venue.name}</p>
                <p className="text-sm text-charcoal-soft">{booking.event.venue.address}, {booking.event.venue.city}</p>
              </div>
            </div>

            <div className="bg-ivory/50 p-4 rounded border border-gold-light/20">
              <p className="text-charcoal-soft uppercase tracking-wider text-[10px] font-semibold mb-2">Admit {seats.length}</p>
              <div className="flex flex-wrap gap-2">
                {seats.map(seat => (
                  <div key={seat.id} className="bg-white border border-gold-light/30 px-3 py-1 rounded-sm text-sm">
                    <span className="font-bold text-burgundy mr-2">{seat.label}</span>
                    <span className="text-xs text-charcoal-soft">{seat.category.name}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* QR Stub */}
          <div className="w-full md:w-64 p-8 flex flex-col items-center justify-center bg-[#FDFBF7]">
            <p className="text-xs font-semibold tracking-widest uppercase text-charcoal-soft mb-4">Scan at Door</p>
            
            {booking.qrCode ? (
              <div className="bg-white p-2 border-2 border-gold-light rounded shadow-sm mb-4">
                <img src={booking.qrCode} alt="Ticket QR Code" className="w-32 h-32 object-contain" />
              </div>
            ) : (
              <div className="w-32 h-32 bg-gray-100 border border-gray-300 flex items-center justify-center mb-4 text-xs text-gray-500 text-center">
                QR Unavailable
              </div>
            )}
            
            <p className="text-[10px] uppercase tracking-wider text-charcoal-soft font-mono">
              REF: {booking.reference}
            </p>
            <p className="text-xs font-bold text-burgundy mt-2">
              ₹{booking.totalAmount.toString()}
            </p>
          </div>
        </div>
      </div>

      {booking.status === 'CONFIRMED' && (
        <div className="mt-12 text-center">
          <p className="text-sm text-charcoal-soft mb-4">Can no longer attend? Let someone else take your seat.</p>
          <CancelButton bookingId={booking.id} />
        </div>
      )}
    </div>
  )
}

// Interactive cancel button component
import CancelButton from './CancelButton'
