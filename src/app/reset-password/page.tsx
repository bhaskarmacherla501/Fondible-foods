'use client'
import { Suspense, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import toast from 'react-hot-toast'
import { Loader2 } from 'lucide-react'

function ResetPasswordForm() {
  const router = useRouter()
  const params = useSearchParams()
  const email  = params.get('email') ?? ''
  const token  = params.get('token') ?? ''

  const [password, setPassword] = useState('')
  const [confirm, setConfirm]   = useState('')
  const [loading, setLoading]   = useState(false)

  if (!email || !token) {
    return (
      <p className="text-center text-brown">
        This reset link is incomplete.{' '}
        <Link href="/forgot-password" className="text-gold-deep font-semibold hover:underline">Request a new one</Link>
      </p>
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password.length < 8) { toast.error('Password must be at least 8 characters'); return }
    if (password !== confirm) { toast.error('Passwords don\'t match'); return }
    setLoading(true)
    try {
      const res  = await fetch('/api/auth/reset-password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, token, password }),
      })
      const data = await res.json()
      if (!data.success) { toast.error(data.error ?? 'Something went wrong'); return }
      toast.success('Password updated — please sign in')
      router.push('/login')
    } catch {
      toast.error('Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="text-sm text-brown/70">Choose a new password for <span className="font-semibold">{email}</span>.</p>
      <input type="password" required minLength={8} placeholder="New password (8+ characters)" value={password}
        autoComplete="new-password" onChange={e => setPassword(e.target.value)} className="input-base" />
      <input type="password" required minLength={8} placeholder="Confirm new password" value={confirm}
        autoComplete="new-password" onChange={e => setConfirm(e.target.value)} className="input-base" />
      <button type="submit" disabled={loading} className="btn-primary w-full justify-center">
        {loading && <Loader2 className="w-4 h-4 animate-spin" />} Update Password
      </button>
    </form>
  )
}

export default function ResetPasswordPage() {
  return (
    <div className="page-container py-20">
      <div className="max-w-md mx-auto">
        <div className="text-center mb-8">
          <span className="section-label">Account Help</span>
          <h1 className="section-title text-brown mt-2">Reset Password</h1>
        </div>
        <div className="card-base p-8">
          <Suspense fallback={<Loader2 className="w-5 h-5 animate-spin mx-auto text-brown/65" />}>
            <ResetPasswordForm />
          </Suspense>
        </div>
      </div>
    </div>
  )
}
