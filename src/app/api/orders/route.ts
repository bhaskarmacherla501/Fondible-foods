import { NextRequest, NextResponse } from 'next/server'
import { OrderService } from '@/services/order.service'
import { PricingError } from '@/services/pricing.service'
import { auth } from '@/lib/auth'
import { z } from 'zod'

// Only what the customer wants to buy is accepted. Any price, discount,
// shipping, tax or total sent by the browser is ignored (zod strips unknown
// keys) and recomputed on the server.
const createOrderSchema = z.object({
  addressId:     z.string().min(1),
  items:         z.array(z.object({
    variantId: z.string().min(1),
    quantity:  z.number().int().positive().max(50),
  })).min(1).max(30),
  paymentMethod: z.enum(['RAZORPAY', 'COD']),
  couponCode:    z.string().trim().max(40).optional(),
  notes:         z.string().max(500).optional(),
})

export async function POST(req: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    const data  = createOrderSchema.parse(await req.json())
    const order = await OrderService.create({ ...data, userId: session.user.id })
    return NextResponse.json({ success: true, data: order }, { status: 201 })
  } catch (err) {
    if (err instanceof z.ZodError)
      return NextResponse.json({ success: false, error: err.errors[0].message }, { status: 422 })
    if (err instanceof PricingError)
      return NextResponse.json({ success: false, error: err.message }, { status: 422 })
    console.error(err)
    return NextResponse.json({ success: false, error: 'Failed to create order' }, { status: 500 })
  }
}

export async function GET(req: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    const sp = req.nextUrl.searchParams
    const result = await OrderService.getByUser(session.user.id, {
      page:  parseInt(sp.get('page')  ?? '1'),
      limit: parseInt(sp.get('limit') ?? '10'),
    })
    return NextResponse.json({ success: true, ...result })
  } catch (err) {
    console.error(err)
    return NextResponse.json({ success: false, error: 'Failed to fetch orders' }, { status: 500 })
  }
}
