// src/app/api/coupons/validate/route.ts
// Preview only: the discount is computed again, from the database, when the
// order is placed (see services/pricing.service.ts).
import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { evaluateCoupon, PricingError } from '@/services/pricing.service'

export async function POST(req: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user) return NextResponse.json({ success: false, error: 'Login required' }, { status: 401 })

    const { code, subtotal } = await req.json()
    if (!code || typeof code !== 'string')
      return NextResponse.json({ success: false, error: 'Coupon code required' }, { status: 422 })

    const { coupon, discount } = await evaluateCoupon(code, session.user.id, Number(subtotal) || 0)

    return NextResponse.json({
      success: true,
      data: {
        code:        coupon.code,
        type:        coupon.type,
        value:       coupon.value,
        discount,
        description: coupon.description,
      },
    })
  } catch (err) {
    if (err instanceof PricingError)
      return NextResponse.json({ success: false, error: err.message }, { status: 422 })
    console.error(err)
    return NextResponse.json({ success: false, error: 'Failed to validate coupon' }, { status: 500 })
  }
}
