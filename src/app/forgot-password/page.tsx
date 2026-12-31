'use client'
import { useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { Loader2, MailCheck } from 'lucide-react'

export default function ForgotPasswordPage() {
  const [email, setEmail]     = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent]       = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      const res  = await fetch('/api/auth/forgot-password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      })
      const data = await res.json()
      if (!data.success) { toast.error(data.error ?? 'Something went wrong'); return }
      setSent(true)
    } catch {
      toast.error('Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="page-container py-20">
      <div className="max-w-md mx-auto">
        <div className="text-center mb-8">
          <span className="section-label">Account Help</span>
          <h1 className="section-title text-brown mt-2">Forgot Password</h1>
        </div>

        <div className="card-base p-8">
          {sent ? (
            <div className="text-center space-y-4">
              <MailCheck className="w-10 h-10 text-gold mx-auto" />
              <p className="text-brown">
                If an account exists for <span className="font-semibold">{email}</span>, we&apos;ve emailed a link
                to reset your password. It expires in 30 minutes.
              </p>
              <p className="text-sm text-brown/75">Can&apos;t find it? Check your spam folder.</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <p className="text-sm text-brown/70">
                Enter the email you signed up with and we&apos;ll send you a link to choose a new password.
              </p>
              <input type="email" required placeholder="Email address" value={email} autoCapitalize="off" autoCorrect="off"
                onChange={e => setEmail(e.target.value)} className="input-base" />
              <button type="submit" disabled={loading} className="btn-primary w-full justify-center">
                {loading && <Loader2 className="w-4 h-4 animate-spin" />} Send Reset Link
              </button>
            </form>
          )}

          <p className="text-center text-sm text-brown/75 mt-6">
            Remembered it? <Link href="/login" className="text-gold-deep font-semibold hover:underline">Back to Sign In</Link>
          </p>
        </div>
      </div>
    </div>
  )
}
