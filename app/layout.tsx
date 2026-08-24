import type { Metadata } from 'next'
import { Playfair_Display, Inter } from 'next/font/google'
import './globals.css'
import Providers from './providers'
import Navbar from '@/components/Navbar'
import Link from 'next/link'

const playfair = Playfair_Display({
  subsets: ['latin'],
  variable: '--font-display',
})

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-body',
})

export const metadata: Metadata = {
  title: 'Stagecraft | Premium Ticket Booking',
  description: 'Experience unforgettable events at our heritage venues.',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <body className={`${playfair.variable} ${inter.variable} antialiased min-h-screen flex flex-col`}>
        <Providers>
          <Navbar />
          <main className="flex-1">{children}</main>

          <footer className="bg-charcoal text-ivory py-12 border-t-4 border-burgundy mt-auto">
            <div className="max-w-7xl mx-auto px-4 grid md:grid-cols-3 gap-8 text-sm">
              <div>
                <h3 className="font-display text-xl text-gold mb-4">Stagecraft</h3>
                <p className="text-ivory/70">Purveyors of fine entertainment since 1924. Experience the extraordinary.</p>
              </div>
              <div>
                <h4 className="font-semibold tracking-wider uppercase mb-4 text-ivory/50">Information</h4>
                <ul className="space-y-2 text-ivory/80">
                  <li><Link href="#" className="hover:text-gold transition-colors">Box Office</Link></li>
                  <li><Link href="#" className="hover:text-gold transition-colors">Accessibility</Link></li>
                  <li><Link href="#" className="hover:text-gold transition-colors">Terms of Service</Link></li>
                </ul>
              </div>
              <div>
                <h4 className="font-semibold tracking-wider uppercase mb-4 text-ivory/50">Contact</h4>
                <ul className="space-y-2 text-ivory/80">
                  <li>contact@stagecraft.com</li>
                  <li>+1 (800) STAGE-99</li>
                  <li>123 Heritage Row, Metropolis</li>
                </ul>
              </div>
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  )
}
