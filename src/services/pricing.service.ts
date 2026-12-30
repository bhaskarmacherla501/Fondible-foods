import prisma from '@/lib/prisma'
import { getStoreSettingsFresh } from '@/lib/settings'
import { validatePincode } from '@/lib/utils'
import { ShiprocketService } from './shiprocket.service'
import type { Coupon } from '@prisma/client'

// Every amount a customer is charged is computed here, from the database.
// Nothing price-related that the browser sends is ever trusted.

export class PricingError extends Error {}

export interface QuoteItemInput {
  variantId: string
  quantity:  number
}

export interface QuotedItem {
  productId:   string
  variantId:   string
  name:        string
  variantName: string
  image:       string
  price:       number
  quantity:    number
  total:       number
}

export interface OrderQuote {
  items:          QuotedItem[]
  subtotal:       number
  discountAmount: number
  couponId:       string | null
  couponCode:     string | null
  shippingAmount: number
  taxAmount:      number
  total:          number
}

const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * Checks a coupon against the current time, its usage limits and the user's
 * own usage, and returns the discount it gives on `subtotal`.
 * Throws PricingError with a customer-facing message when it can't be used.
 */
export async function evaluateCoupon(code: string, userId: string, subtotal: number) {
  const coupon = await prisma.coupon.findUnique({ where: { code: code.trim().toUpperCase() } })
  const now = new Date()

  if (!coupon || !coupon.isActive)                       throw new PricingError('Invalid or expired coupon')
  if (coupon.startsAt && coupon.startsAt > now)          throw new PricingError('This coupon is not active yet')
  if (coupon.expiresAt && coupon.expiresAt < now)        throw new PricingError('Coupon has expired')
  if (coupon.usageLimit != null && coupon.usageCount >= coupon.usageLimit)
                                                         throw new PricingError('Coupon usage limit reached')
  if (coupon.minOrderAmount && subtotal < coupon.minOrderAmount)
    throw new PricingError(`Minimum order amount ₹${coupon.minOrderAmount} required`)

  if (coupon.perUserLimit != null) {
    const used = await prisma.couponUsage.count({ where: { couponId: coupon.id, userId } })
    if (used >= coupon.perUserLimit) throw new PricingError('You have already used this coupon')
  }

  return { coupon, discount: couponDiscount(coupon, subtotal) }
}

function couponDiscount(coupon: Coupon, subtotal: number) {
  let discount = 0
  if (coupon.type === 'PERCENTAGE') {
    discount = (subtotal * coupon.value) / 100
    if (coupon.maxDiscount) discount = Math.min(discount, coupon.maxDiscount)
  } else if (coupon.type === 'FLAT') {
    discount = Math.min(coupon.value, subtotal)
  }
  // FREE_SHIPPING gives no item discount; shipping is zeroed in quoteOrder.
  return Math.round(discount)
}

export async function quoteOrder(input: {
  userId:      string
  items:       QuoteItemInput[]
  couponCode?: string | null
  pincode:     string
  cod:         boolean
}): Promise<OrderQuote> {
  // Merge duplicate lines for the same variant.
  const qtyByVariant = new Map<string, number>()
  for (const { variantId, quantity } of input.items) {
    if (!Number.isInteger(quantity) || quantity <= 0) throw new PricingError('Invalid quantity')
    qtyByVariant.set(variantId, (qtyByVariant.get(variantId) ?? 0) + quantity)
  }
  if (qtyByVariant.size === 0) throw new PricingError('Your cart is empty')

  const variants = await prisma.productVariant.findMany({
    where:   { id: { in: [...qtyByVariant.keys()] } },
    include: { product: { select: { id: true, name: true, images: true, isActive: true } } },
  })

  const items: QuotedItem[] = []
  let totalWeightKg = 0
  for (const [variantId, quantity] of qtyByVariant) {
    const v = variants.find(x => x.id === variantId)
    if (!v || !v.isActive || !v.product.isActive)
      throw new PricingError('An item in your cart is no longer available — please refresh your cart')
    if (v.stock < quantity)
      throw new PricingError(`Only ${v.stock} left of ${v.product.name} (${v.name})`)
    items.push({
      productId:   v.product.id,
      variantId:   v.id,
      name:        v.product.name,
      variantName: v.name,
      image:       v.product.images[0] ?? '',
      price:       v.price,
      quantity,
      total:       round2(v.price * quantity),
    })
    totalWeightKg += ((v.weight ?? 230) * quantity) / 1000
  }

  const subtotal = round2(items.reduce((s, i) => s + i.total, 0))

  let discountAmount = 0
  let couponId: string | null = null
  let couponCode: string | null = null
  let freeShipping = false
  if (input.couponCode?.trim()) {
    const { coupon, discount } = await evaluateCoupon(input.couponCode, input.userId, subtotal)
    discountAmount = discount
    couponId       = coupon.id
    couponCode     = coupon.code
    freeShipping   = coupon.type === 'FREE_SHIPPING'
  }

  const settings = await getStoreSettingsFresh()
  let shippingAmount = 0
  if (!freeShipping && subtotal < settings.freeShippingThreshold) {
    shippingAmount = settings.shippingFee
    if (validatePincode(input.pincode)) {
      const live = await ShiprocketService.checkServiceability(input.pincode, totalWeightKg, input.cod)
        .catch(() => null)
      if (live) shippingAmount = live.rate
    }
  }

  const taxAmount = Math.round(subtotal * settings.taxRate)
  const total     = round2(Math.max(0, subtotal - discountAmount + shippingAmount + taxAmount))

  return { items, subtotal, discountAmount, couponId, couponCode, shippingAmount, taxAmount, total }
}
