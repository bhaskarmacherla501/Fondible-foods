import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requestPasswordReset } from '@/services/password-reset.service'

export async function POST(req: NextRequest) {
  try {
    const { email } = z.object({ email: z.string().email() }).parse(await req.json())
    await requestPasswordReset(email)
  } catch (err) {
    if (err instanceof z.ZodError)
      return NextResponse.json({ success: false, error: 'Please enter a valid email address' }, { status: 422 })
    console.error('Password reset request failed:', err)
  }
  // Same answer whether or not the account exists.
  return NextResponse.json({
    success: true,
    message: 'If an account exists for that email, we have sent a link to reset your password.',
  })
}
