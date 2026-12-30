import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { createRazorpayOrder, verifyRazorpaySignature } from '@/lib/razorpay'
import prisma from '@/lib/prisma'
import { OrderService } from '@/services/order.service'
import { z } from 'zod'

// POST /api/payments — create a Razorpay order for one of the user's own unpaid orders
export async function POST(req: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

    const { orderId } = z.object({ orderId: z.string().min(1) }).parse(await req.json())
    const order = await prisma.order.findFirst({ where: { id: orderId, userId: session.user.id } })
    if (!order) return NextResponse.json({ success: false, error: 'Order not found' }, { status: 404 })
    if (order.paymentMethod !== 'RAZORPAY')
      return NextResponse.json({ success: false, error: 'This order is not an online-payment order' }, { status: 400 })
    if (order.paymentStatus === 'PAID')
      return NextResponse.json({ success: false, error: 'This order is already paid' }, { status: 409 })
    if (order.status === 'CANCELLED')
      return NextResponse.json({ success: false, error: 'This order was cancelled' }, { status: 409 })

    // The amount always comes from the stored order, which was priced on the server.
    const rzpOrder = await createRazorpayOrder(order.total, order.orderNumber, order.id)

    await prisma.payment.upsert({
      where:  { orderId },
      create: { orderId, razorpayOrderId: rzpOrder.id, amount: order.total, method: 'RAZORPAY', currency: 'INR' },
      update: { razorpayOrderId: rzpOrder.id, amount: order.total },
    })

    return NextResponse.json({
      success: true,
      data: {
        razorpayOrderId: rzpOrder.id,
        amount:          rzpOrder.amount,
        currency:        rzpOrder.currency,
        keyId:           process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
      },
    })
  } catch (err) {
    console.error(err)
    return NextResponse.json({ success: false, error: 'Payment init failed' }, { status: 500 })
  }
}

// PATCH /api/payments — verify & confirm payment
export async function PATCH(req: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

    const schema = z.object({
      orderId:             z.string(),
      razorpayOrderId:     z.string(),
      razorpayPaymentId:   z.string(),
      razorpaySignature:   z.string(),
    })
    const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = schema.parse(await req.json())

    // The order must be this user's, and the Razorpay order being confirmed must
    // be the one we created for THIS order — otherwise a genuine payment for a
    // cheap order could be replayed to mark a different order as paid.
    const payment = await prisma.payment.findUnique({
      where:   { orderId },
      include: { order: { select: { userId: true } } },
    })
    if (!payment || payment.order.userId !== session.user.id)
      return NextResponse.json({ success: false, error: 'Order not found' }, { status: 404 })
    if (!payment.razorpayOrderId || payment.razorpayOrderId !== razorpayOrderId)
      return NextResponse.json({ success: false, error: 'Payment does not match this order' }, { status: 400 })

    if (!verifyRazorpaySignature(razorpayOrderId, razorpayPaymentId, razorpaySignature))
      return NextResponse.json({ success: false, error: 'Invalid signature' }, { status: 400 })

    await OrderService.markPaid(orderId, razorpayPaymentId, razorpaySignature)

    return NextResponse.json({ success: true, message: 'Payment confirmed' })
  } catch (err) {
    console.error(err)
    return NextResponse.json({ success: false, error: 'Payment verification failed' }, { status: 500 })
  }
}
