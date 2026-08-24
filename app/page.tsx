import Link from 'next/link'
import { prisma } from '@/lib/prisma'

export default async function Home() {
  // Fetch a couple of upcoming events
  const featuredEvents = await prisma.event.findMany({
    where: { status: 'PUBLISHED', date: { gte: new Date() } },
    orderBy: { date: 'asc' },
    take: 3,
    include: { venue: true },
  }).catch(() => []) // Catch DB errors gracefully if not migrated yet

  return (
    <div className="flex flex-col">
      {/* Hero Section */}
      <section className="relative h-[80vh] flex items-center justify-center overflow-hidden">
        <div className="absolute inset-0 bg-charcoal/40 z-10" />
        <div 
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: 'url("https://images.unsplash.com/photo-1514320291840-2e0a9bf2a9ae?q=80&w=2000&auto=format&fit=crop")' }}
        />
        <div className="relative z-20 text-center text-ivory max-w-3xl px-4">
          <h1 className="text-5xl md:text-7xl mb-6 tracking-tight drop-shadow-lg">
            Curated Experiences.<br />Unforgettable Evenings.
          </h1>
          <p className="text-lg md:text-xl font-light mb-10 text-ivory/90 max-w-2xl mx-auto">
            Reserve your seat at the world&apos;s most prestigious performances.
          </p>
          <div className="flex gap-4 justify-center">
            <Link href="/events" className="btn-primary">
              View Calendar
            </Link>
          </div>
        </div>
      </section>

      {/* Featured Events */}
      <section className="py-24 max-w-7xl mx-auto px-4 w-full">
        <div className="flex justify-between items-end mb-12 border-b border-gold-light/30 pb-4">
          <h2 className="text-3xl text-burgundy">Upcoming Performances</h2>
          <Link href="/events" className="text-sm font-semibold tracking-wider uppercase text-gold hover:text-burgundy transition-colors">
            See All →
          </Link>
        </div>

        {featuredEvents.length === 0 ? (
          <div className="text-center py-20 text-charcoal-soft">
            <p>No upcoming events currently scheduled.</p>
          </div>
        ) : (
          <div className="grid md:grid-cols-3 gap-8">
            {featuredEvents.map(event => (
              <Link href={`/events/${event.id}`} key={event.id} className="group card-luxury overflow-hidden flex flex-col h-full">
                <div className="relative h-64 overflow-hidden">
                  <div className="absolute inset-0 bg-black/20 group-hover:bg-transparent transition-all z-10" />
                  <img 
                    src={event.imageUrl || 'https://images.unsplash.com/photo-1507676184212-d0330a15233c?auto=format&fit=crop&w=800&q=80'} 
                    alt={event.title}
                    className="w-full h-full object-cover transform group-hover:scale-105 transition-transform duration-700"
                  />
                  <div className="absolute top-4 right-4 z-20 bg-ivory/90 backdrop-blur-sm px-3 py-1 text-xs font-semibold tracking-wider text-burgundy border border-gold-light/50 shadow-sm uppercase">
                    {event.type}
                  </div>
                </div>
                <div className="p-6 flex-1 flex flex-col">
                  <p className="text-xs font-semibold tracking-widest uppercase text-gold mb-2">
                    {new Date(event.date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' })}
                  </p>
                  <h3 className="text-xl text-burgundy mb-2 group-hover:text-gold transition-colors">{event.title}</h3>
                  <p className="text-sm text-charcoal-soft font-medium mt-auto pt-4 border-t border-gold-light/20">
                    📍 {event.venue.name}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
