import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { verifyWebhookSignature, toPaise } from '@/lib/razorpay'
import { OrderService } from '@/services/order.service'

// Razorpay → us. Configure in the Razorpay dashboard with the events
// payment.captured, payment.failed and refund.processed, and put the same
// webhook secret in the RAZORPAY_WEBHOOK_SECRET env var.
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text()
    if (!verifyWebhookSignature(rawBody, req.headers.get('x-razorpay-signature')))
      return NextResponse.json({ error: 'Invalid signature' }, { status: 400 })

    const { event: eventName, payload } = JSON.parse(rawBody)

    switch (eventName) {
      case 'payment.captured': {
        const entity  = payload.payment.entity
        const payment = await prisma.payment.findUnique({ where: { razorpayOrderId: entity.order_id } })
        if (!payment) break
        if (entity.amount !== toPaise(payment.amount)) {
          console.error(`Webhook amount mismatch for order ${payment.orderId}: got ${entity.amount}, expected ${toPaise(payment.amount)}`)
          break
        }
        await OrderService.markPaid(payment.orderId, entity.id)
        break
      }
      case 'payment.failed': {
        const entity = payload.payment.entity
        await prisma.payment.updateMany({
          where: { razorpayOrderId: entity.order_id, status: { not: 'PAID' } },
          data:  { status: 'FAILED', failureReason: entity.error_description ?? null },
        })
        break
      }
      case 'refund.processed':
      case 'refund.created': {
        await prisma.refund.updateMany({
          where: { razorpayRefundId: payload.refund.entity.id },
          data:  { status: 'processed', processedAt: new Date() },
        })
        break
      }
    }

    return NextResponse.json({ received: true })
  } catch (err) {
    console.error('Webhook error:', err)
    return NextResponse.json({ error: 'Webhook processing failed' }, { status: 500 })
  }
}
