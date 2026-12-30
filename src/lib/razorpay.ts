import Razorpay from 'razorpay'
import crypto from 'crypto'

let _razorpay: Razorpay | null = null

function getRazorpay(): Razorpay {
  if (!_razorpay) {
    _razorpay = new Razorpay({
      key_id:     process.env.RAZORPAY_KEY_ID!,
      key_secret: process.env.RAZORPAY_KEY_SECRET!,
    })
  }
  return _razorpay
}

export const toPaise = (amount: number) => Math.round(amount * 100)

export async function createRazorpayOrder(amount: number, receipt: string, orderId: string) {
  return getRazorpay().orders.create({
    amount:   toPaise(amount),
    currency: 'INR',
    receipt,
    notes:    { orderId, orderNumber: receipt },
  })
}

/** Constant-time comparison of two hex HMAC digests. */
function safeEqualHex(expected: string, received: string | null | undefined): boolean {
  if (!received) return false
  const a = Buffer.from(expected, 'utf8')
  const b = Buffer.from(received, 'utf8')
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

/**
 * Verifies a webhook's X-Razorpay-Signature. Razorpay signs webhooks with the
 * webhook secret set in the Razorpay dashboard, which is NOT the API key secret.
 */
export function verifyWebhookSignature(rawBody: string, signature: string | null): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET
  if (!secret) {
    console.error('RAZORPAY_WEBHOOK_SECRET is not set; rejecting webhook')
    return false
  }
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex')
  return safeEqualHex(expected, signature)
}

export function verifyRazorpaySignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  signature: string
): boolean {
  const body    = `${razorpayOrderId}|${razorpayPaymentId}`
  const expected = crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!)
    .update(body)
    .digest('hex')
  return safeEqualHex(expected, signature)
}

export async function createRazorpayRefund(paymentId: string, amount: number) {
  return getRazorpay().payments.refund(paymentId, {
    amount: Math.round(amount * 100),
  })
}
