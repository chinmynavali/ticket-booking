'use client'

import Link from 'next/link'
import { useSession, signOut } from 'next-auth/react'
import { usePathname } from 'next/navigation'

export default function Navbar() {
  const { data: session, status } = useSession()
  const pathname = usePathname()

  const isActive = (path: string) => {
    if (path === '/') return pathname === '/'
    return pathname.startsWith(path)
  }

  const role = session?.user?.role

  return (
    <header className="border-b border-gold-light/20 bg-ivory/90 backdrop-blur-md sticky top-0 z-50 transition-all">
      <div className="max-w-7xl mx-auto px-4 h-20 flex items-center justify-between">
        {/* Brand */}
        <Link href="/" className="font-display text-2xl font-bold text-burgundy flex items-center gap-2 tracking-wide">
          <span className="text-gold text-xl">✧</span> Stagecraft
        </Link>
        
        {/* Primary Navigation */}
        <nav className="hidden md:flex items-center gap-8 text-sm font-medium tracking-wider uppercase">
          <Link 
            href="/events" 
            className={`transition-colors hover:text-burgundy ${isActive('/events') ? 'text-burgundy font-bold border-b-2 border-burgundy pb-1' : 'text-charcoal-soft'}`}
          >
            Events
          </Link>
          
          {session?.user && (
            <Link 
              href="/bookings" 
              className={`transition-colors hover:text-burgundy ${isActive('/bookings') ? 'text-burgundy font-bold border-b-2 border-burgundy pb-1' : 'text-charcoal-soft'}`}
            >
              My Tickets
            </Link>
          )}

          {/* Organiser Links */}
          {(role === 'ORGANISER' || role === 'ADMIN') && (
            <Link 
              href="/organiser" 
              className={`transition-colors hover:text-burgundy ${isActive('/organiser') ? 'text-burgundy font-bold border-b-2 border-burgundy pb-1' : 'text-charcoal-soft'}`}
            >
              Organiser Hub
            </Link>
          )}

          {/* Admin Links */}
          {role === 'ADMIN' && (
            <Link 
              href="/admin" 
              className={`transition-colors hover:text-burgundy ${isActive('/admin') ? 'text-burgundy font-bold border-b-2 border-burgundy pb-1' : 'text-charcoal-soft'}`}
            >
              Admin Portal
            </Link>
          )}
        </nav>

        {/* User / Auth section */}
        <div className="flex items-center gap-4">
          {status === 'loading' ? (
            <div className="w-20 h-8 bg-charcoal/5 animate-pulse rounded"></div>
          ) : session?.user ? (
            <div className="flex items-center gap-4">
              <div className="hidden sm:flex flex-col items-end">
                <span className="text-sm font-semibold text-charcoal">{session.user.name}</span>
                <span className={`text-[10px] font-bold tracking-widest px-2 py-0.5 rounded uppercase ${
                  role === 'ADMIN' 
                    ? 'bg-purple-100 text-purple-900 border border-purple-300' 
                    : role === 'ORGANISER'
                    ? 'bg-amber-100 text-amber-900 border border-amber-300'
                    : 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                }`}>
                  {role}
                </span>
              </div>
              <button
                onClick={() => signOut({ callbackUrl: '/' })}
                className="text-xs font-semibold uppercase tracking-wider text-burgundy hover:text-gold border border-gold-light/40 px-3 py-1.5 rounded transition-all hover:bg-gold-pale/30"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <Link 
                href="/auth/login" 
                className="text-sm font-semibold text-burgundy hover:text-gold transition-colors px-3 py-2"
              >
                Sign In
              </Link>
              <Link 
                href="/auth/register" 
                className="btn-primary text-xs uppercase tracking-wider !px-4 !py-2 rounded-sm"
              >
                Register
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
