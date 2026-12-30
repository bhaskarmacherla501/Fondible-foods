import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { resetPassword, PasswordResetError } from '@/services/password-reset.service'

const schema = z.object({
  email:    z.string().email(),
  token:    z.string().min(20).max(200),
  password: z.string().min(8, 'Password must be at least 8 characters').max(200),
})

export async function POST(req: NextRequest) {
  try {
    const { email, token, password } = schema.parse(await req.json())
    await resetPassword(email, token, password)
    return NextResponse.json({ success: true, message: 'Your password has been updated. You can sign in now.' })
  } catch (err) {
    if (err instanceof z.ZodError)
      return NextResponse.json({ success: false, error: err.errors[0].message }, { status: 422 })
    if (err instanceof PasswordResetError)
      return NextResponse.json({ success: false, error: err.message }, { status: 400 })
    console.error('Password reset failed:', err)
    return NextResponse.json({ success: false, error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
