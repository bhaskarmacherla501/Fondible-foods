import prisma from '@/lib/prisma'
import { revalidateStorefront } from '@/lib/cache'
import { generateOrderNumber, getPaginationMeta } from '@/lib/utils'
import { NotificationService } from './notification.service'
import { ShiprocketService } from './shiprocket.service'
import { quoteOrder, PricingError, type QuoteItemInput } from './pricing.service'
import type { Prisma } from '@prisma/client'
import type { OrderStatus, PaymentMethod, PaginationParams } from '@/types'

export class OrderService {
  /**
   * Creates an order. Prices, discount, shipping, tax and total all come from
   * quoteOrder (database values); the client only says what it wants to buy.
   */
  static async create(data: {
    userId:        string
    addressId:     string
    items:         QuoteItemInput[]
    paymentMethod: PaymentMethod
    couponCode?:   string
    notes?:        string
  }) {
    const address = await prisma.address.findFirst({
      where: { id: data.addressId, userId: data.userId },
    })
    if (!address) throw new PricingError('Please choose a valid delivery address')

    const quote = await quoteOrder({
      userId:     data.userId,
      items:      data.items,
      couponCode: data.couponCode,
      pincode:    address.pincode,
      cod:        data.paymentMethod === 'COD',
    })

    const orderNumber = generateOrderNumber()

    const order = await prisma.$transaction(async (tx) => {
      // Take stock atomically: the update only matches while enough is left,
      // so two buyers can't both get the last pack.
      for (const item of quote.items) {
        const taken = await tx.productVariant.updateMany({
          where: { id: item.variantId, stock: { gte: item.quantity } },
          data:  { stock: { decrement: item.quantity } },
        })
        if (taken.count === 0)
          throw new PricingError(`${item.name} (${item.variantName}) just sold out — please update your cart`)
      }

      // Claim a coupon use atomically against its global limit.
      if (quote.couponId) {
        const coupon = await tx.coupon.findUniqueOrThrow({ where: { id: quote.couponId } })
        const claimed = await tx.coupon.updateMany({
          where: {
            id: coupon.id,
            ...(coupon.usageLimit != null ? { usageCount: { lt: coupon.usageLimit } } : {}),
          },
          data: { usageCount: { increment: 1 } },
        })
        if (claimed.count === 0) throw new PricingError('Coupon usage limit reached')
      }

      const created = await tx.order.create({
        data: {
          orderNumber,
          userId:         data.userId,
          addressId:      address.id,
          paymentMethod:  data.paymentMethod,
          subtotal:       quote.subtotal,
          discountAmount: quote.discountAmount,
          couponCode:     quote.couponCode,
          shippingAmount: quote.shippingAmount,
          taxAmount:      quote.taxAmount,
          total:          quote.total,
          notes:          data.notes,
          expectedDelivery: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
          items: {
            create: quote.items.map(item => ({
              productId: item.productId,
              variantId: item.variantId,
              name:      `${item.name} — ${item.variantName}`,
              image:     item.image,
              price:     item.price,
              quantity:  item.quantity,
              total:     item.total,
            })),
          },
          timeline: {
            create: { status: 'PLACED', note: 'Order placed successfully' },
          },
        },
        include: { items: true, address: true, timeline: true },
      })

      for (const item of quote.items) {
        await tx.inventory.create({
          data: {
            variantId: item.variantId,
            quantity:  -item.quantity,
            type:      'out',
            reason:    'sale',
            reference: created.id,
          },
        })
      }

      if (quote.couponId) {
        await tx.couponUsage.create({
          data: { couponId: quote.couponId, userId: data.userId, orderId: created.id },
        })
      }

      // Reward points are no longer given here: an order that is never paid
      // must not earn points. See awardRewardPoints().

      return created
    })

    revalidateStorefront() // stock changed
    NotificationService.orderPlaced(data.userId, order.orderNumber, order.total).catch(console.error)

    return order
  }

  /**
   * Marks a Razorpay order as paid. Safe to call more than once (browser
   * callback and webhook both call it): only the first call changes anything.
   * Returns false if the payment was already recorded.
   */
  static async markPaid(orderId: string, razorpayPaymentId: string, razorpaySignature?: string) {
    const changed = await prisma.$transaction(async (tx) => {
      const res = await tx.payment.updateMany({
        where: { orderId, status: { not: 'PAID' } },
        data: {
          razorpayPaymentId,
          ...(razorpaySignature ? { razorpaySignature } : {}),
          status: 'PAID',
          paidAt: new Date(),
        },
      })
      if (res.count === 0) return false

      const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } })
      await tx.order.update({
        where: { id: orderId },
        data: {
          paymentStatus: 'PAID',
          ...(order.status === 'PLACED' ? { status: 'CONFIRMED' } : {}),
        },
      })
      await tx.orderTimeline.create({
        data: { orderId, status: order.status === 'PLACED' ? 'CONFIRMED' : order.status, note: 'Payment received successfully' },
      })
      await OrderService.awardRewardPoints(tx, orderId)
      return true
    })
    return changed
  }

  /** 1 point per ₹10 of the order total, given once per order. */
  static async awardRewardPoints(tx: Prisma.TransactionClient, orderId: string) {
    const already = await tx.rewardHistory.findFirst({
      where: { reference: orderId, type: 'earned', reason: 'order' },
    })
    if (already) return
    const order  = await tx.order.findUniqueOrThrow({ where: { id: orderId } })
    const points = Math.floor(order.total / 10)
    if (points <= 0) return
    await tx.user.update({
      where: { id: order.userId },
      data:  { rewardPoints: { increment: points } },
    })
    await tx.rewardHistory.create({
      data: { userId: order.userId, points, type: 'earned', reason: 'order', reference: orderId },
    })
  }

  static async updateStatus(orderId: string, status: OrderStatus, note?: string) {
    const order = await prisma.$transaction(async (tx) => {
      const before = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } })
      const updated = await tx.order.update({
        where: { id: orderId },
        data:  { status, ...(status === 'DELIVERED' ? { deliveredAt: new Date() } : {}) },
        include: { user: true },
      })
      await tx.orderTimeline.create({
        data: { orderId, status, note },
      })

      // Put stock back the first time an order is cancelled.
      if (status === 'CANCELLED' && before.status !== 'CANCELLED') {
        for (const item of before.items) {
          await tx.productVariant.update({
            where: { id: item.variantId },
            data:  { stock: { increment: item.quantity } },
          })
          await tx.inventory.create({
            data: { variantId: item.variantId, quantity: item.quantity, type: 'in', reason: 'cancelled', reference: orderId },
          })
        }
      }

      // Cash-on-delivery orders earn points once delivered (i.e. paid).
      if (status === 'DELIVERED' && before.paymentMethod === 'COD') {
        await OrderService.awardRewardPoints(tx, orderId)
      }

      return updated
    })

    if (status === 'CANCELLED') revalidateStorefront() // stock restored

    NotificationService.orderStatusUpdate(
      order.userId, order.orderNumber, status
    ).catch(console.error)

    if (status === 'CONFIRMED' && !order.awbNumber) {
      OrderService.bookShipment(orderId).catch(console.error)
    }

    return order
  }

  static async bookShipment(orderId: string) {
    const order = await prisma.order.findUniqueOrThrow({
      where:   { id: orderId },
      include: { items: true, address: true, user: { select: { email: true, phone: true } } },
    })

    const shipment = await ShiprocketService.createShipment(order)

    await prisma.order.update({
      where: { id: orderId },
      data: {
        logisticsProvider: 'SHIPROCKET',
        awbNumber:         shipment.awbNumber,
        trackingUrl:       shipment.trackingUrl,
      },
    })

    await prisma.orderTimeline.create({
      data: { orderId, status: 'CONFIRMED', note: `Shipment booked via Shiprocket — AWB ${shipment.awbNumber}` },
    })
  }

  static async getByUser(userId: string, params: PaginationParams) {
    const { page = 1, limit = 10 } = params
    const [total, orders] = await Promise.all([
      prisma.order.count({ where: { userId } }),
      prisma.order.findMany({
        where:   { userId },
        include: { items: true, address: true, timeline: true },
        orderBy: { createdAt: 'desc' },
        skip:    (page - 1) * limit,
        take:    limit,
      }),
    ])
    return { orders, pagination: getPaginationMeta(total, page, limit) }
  }

  static async getById(orderId: string, userId?: string) {
    return prisma.order.findFirst({
      where:   { id: orderId, ...(userId ? { userId } : {}) },
      include: { items: true, address: true, timeline: { orderBy: { createdAt: 'asc' } }, payment: true },
    })
  }

  static async recordShipmentUpdate(orderNumber: string, mappedStatus: OrderStatus | null, note: string) {
    const order = await prisma.order.findUnique({ where: { orderNumber } })
    if (!order) return

    if (mappedStatus) {
      await OrderService.updateStatus(order.id, mappedStatus, note)
    } else {
      await prisma.orderTimeline.create({ data: { orderId: order.id, status: order.status, note } })
    }
  }

  static async getByOrderNumber(orderNumber: string) {
    return prisma.order.findUnique({
      where:   { orderNumber },
      include: { items: true, address: true, timeline: { orderBy: { createdAt: 'asc' } } },
    })
  }

  static async getAll(params: PaginationParams & { status?: string }) {
    const { page = 1, limit = 20, search, status } = params
    const where: Record<string, unknown> = {}
    if (status) where.status = status
    if (search) where.orderNumber = { contains: search, mode: 'insensitive' }

    const [total, orders] = await Promise.all([
      prisma.order.count({ where }),
      prisma.order.findMany({
        where,
        include: { user: { select: { name: true, email: true, phone: true } }, items: true, address: true },
        orderBy: { createdAt: 'desc' },
        skip:    (page - 1) * limit,
        take:    limit,
      }),
    ])
    return { orders, pagination: getPaginationMeta(total, page, limit) }
  }

  static async getDashboardStats() {
    const now   = new Date()
    const month = new Date(now.getFullYear(), now.getMonth(), 1)
    const prev  = new Date(now.getFullYear(), now.getMonth() - 1, 1)

    const [thisMonth, lastMonth, pending, customers, customersThisMonth, customersLastMonth, lowStock] = await Promise.all([
      prisma.order.aggregate({
        where:   { createdAt: { gte: month }, paymentStatus: 'PAID' },
        _sum:    { total: true },
        _count:  true,
      }),
      prisma.order.aggregate({
        where:   { createdAt: { gte: prev, lt: month }, paymentStatus: 'PAID' },
        _sum:    { total: true },
        _count:  true,
      }),
      prisma.order.count({ where: { status: { in: ['PLACED', 'CONFIRMED', 'PACKED'] } } }),
      prisma.user.count({ where: { role: 'CUSTOMER' } }),
      prisma.user.count({ where: { role: 'CUSTOMER', createdAt: { gte: month } } }),
      prisma.user.count({ where: { role: 'CUSTOMER', createdAt: { gte: prev, lt: month } } }),
      prisma.productVariant.count({ where: { stock: { lte: prisma.productVariant.fields.lowStockAt } } }),
    ])

    const rev   = thisMonth._sum.total    ?? 0
    const prevR = lastMonth._sum.total    ?? 0
    const ord   = thisMonth._count
    const prevO = lastMonth._count

    return {
      totalRevenue:     rev,
      totalOrders:      ord,
      totalCustomers:   customers,
      avgOrderValue:    ord > 0 ? rev / ord : 0,
      revenueGrowth:    prevR > 0 ? ((rev - prevR) / prevR) * 100 : 0,
      ordersGrowth:     prevO > 0 ? ((ord - prevO) / prevO) * 100 : 0,
      customersGrowth:  customersLastMonth > 0 ? ((customersThisMonth - customersLastMonth) / customersLastMonth) * 100 : 0,
      pendingOrders:    pending,
      lowStockProducts: lowStock,
    }
  }
}
