import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { generateOTP, validatePhone } from '@/lib/utils'
import { NotificationService } from '@/services/notification.service'
import { z } from 'zod'

export async function POST(req: NextRequest) {
  // Don't claim an OTP was sent when nothing can deliver it
  if (process.env.NEXT_PUBLIC_PHONE_OTP_ENABLED !== 'true')
    return NextResponse.json({ success: false, error: 'Phone login is not available yet. Please sign in with email or Google.' }, { status: 503 })

  try {
    const { phone } = z.object({ phone: z.string().min(10) }).parse(await req.json())
    if (!validatePhone(phone)) return NextResponse.json({ success: false, error: 'Invalid phone number' }, { status: 422 })

    // Rate limit: max 3 OTPs per 10 minutes
    const recent = await prisma.oTP.count({
      where: { phone, purpose: 'login', createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) } },
    })
    if (recent >= 3) return NextResponse.json({ success: false, error: 'Too many OTP requests. Try again in 10 minutes.' }, { status: 429 })

    // Invalidate old OTPs
    await prisma.oTP.updateMany({
      where: { phone, purpose: 'login', used: false },
      data:  { used: true },
    })

    const code = generateOTP(6)
    await prisma.oTP.create({
      data: { phone, code, purpose: 'login', expiresAt: new Date(Date.now() + 10 * 60 * 1000) },
    })

    const sent = await NotificationService.sendOTP(phone, code)
    if (!sent) {
      await prisma.oTP.updateMany({ where: { phone, purpose: 'login', used: false }, data: { used: true } })
      return NextResponse.json({ success: false, error: "We couldn't send the code to WhatsApp. Please try again or sign in with email or Google." }, { status: 502 })
    }

    // In dev, return the OTP for testing
    return NextResponse.json({
      success: true,
      message: 'OTP sent successfully',
      ...(process.env.NODE_ENV === 'development' ? { _dev_otp: code } : {}),
    })
  } catch (err) {
    if (err instanceof z.ZodError)
      return NextResponse.json({ success: false, error: err.errors[0].message }, { status: 422 })
    console.error(err)
    return NextResponse.json({ success: false, error: 'Failed to send OTP' }, { status: 500 })
  }
}
