'use client'

import { Suspense, useState } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const callbackUrl = searchParams.get('callbackUrl') || '/'
  
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    const res = await signIn('credentials', {
      redirect: false,
      email,
      password,
    })

    if (res?.error) {
      setError('Invalid email or password')
      setLoading(false)
    } else {
      router.push(callbackUrl)
      router.refresh()
    }
  }

  return (
    <div className="card-luxury p-8 w-full max-w-md">
      <h1 className="font-display text-3xl text-burgundy mb-6 text-center">Sign In</h1>
      
      {error && (
        <div className="bg-red-100 text-red-800 p-3 text-sm mb-6 rounded text-center">
          {error}
        </div>
      )}

      {/* Demo credentials helper */}
      <div className="bg-ivory/50 border border-gold-light/30 p-4 text-xs text-charcoal-soft mb-6 rounded-sm">
        <p className="font-semibold mb-1 uppercase tracking-wider text-gold">Demo Accounts</p>
        <ul className="space-y-1">
          <li><span className="font-medium text-burgundy">customer1@example.com</span> / password123</li>
          <li><span className="font-medium text-burgundy">customer2@example.com</span> / password123</li>
          <li><span className="font-medium text-burgundy">organiser@stagecraft.com</span> / password123</li>
        </ul>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 flex flex-col">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-charcoal-soft mb-1">Email</label>
          <input 
            type="email" 
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full border border-gray-300 p-3 rounded-sm focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-charcoal-soft mb-1">Password</label>
          <input 
            type="password" 
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full border border-gray-300 p-3 rounded-sm focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold"
          />
        </div>
        <button 
          type="submit" 
          disabled={loading}
          className="btn-primary w-full mt-4"
        >
          {loading ? 'Signing in...' : 'Sign In'}
        </button>
      </form>

      <div className="mt-6 text-center text-sm text-charcoal-soft">
        Don&apos;t have an account?{' '}
        <Link href="/auth/register" className="text-burgundy font-semibold hover:underline">
          Sign Up
        </Link>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <div className="min-h-[80vh] flex items-center justify-center py-12 px-4">
      {/* Suspense is required because LoginForm uses useSearchParams() */}
      <Suspense fallback={<div className="text-center text-charcoal-soft">Loading...</div>}>
        <LoginForm />
      </Suspense>
    </div>
  )
}
