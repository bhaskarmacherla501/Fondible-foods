'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Minus, Plus, ShoppingBag, Truck, Clock } from 'lucide-react'
import toast from 'react-hot-toast'
import { useCartStore } from '@/store/cart.store'
import { formatPrice, packLabel } from '@/lib/utils'

interface Variant {
  id: string
  name: string
  price: number
  comparePrice: number | null
  stock: number
  weight?: number | null
}

export function ProductActions({
  productId, productName, image, variants, freeShippingThreshold,
}: {
  productId: string
  productName: string
  image: string
  variants: Variant[]
  freeShippingThreshold?: number
}) {
  const router = useRouter()
  const [variantId, setVariantId] = useState(variants[0]?.id)
  const [qty, setQty] = useState(1)
  const addItem = useCartStore(s => s.addItem)

  // Phone-only buy bar that appears once the main buttons scroll out of view
  const buttonsRef = useRef<HTMLDivElement>(null)
  const [showBar, setShowBar] = useState(false)
  useEffect(() => {
    const el = buttonsRef.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setShowBar(!e.isIntersecting && e.boundingClientRect.top < 0))
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const variant = variants.find(v => v.id === variantId) ?? variants[0]
  if (!variant) return <p className="text-sm text-red-500">Currently unavailable</p>

  const outOfStock = variant.stock <= 0

  const handleAddToCart = () => {
    addItem({
      productId, variantId: variant.id, name: productName,
      variantName: variant.name, price: variant.price, image, stock: variant.stock,
    }, qty)
    toast.success(`${productName} added to cart`)
  }

  const handleBuyNow = () => {
    handleAddToCart()
    router.push('/checkout')
  }

  return (
    <div>
      {/* Variant selector */}
      {variants.length > 1 && (
        <div className="mb-6">
          <p className="text-sm font-semibold text-brown mb-2">Pack Size</p>
          <div className="flex flex-wrap gap-2">
            {variants.map(v => (
              <button key={v.id} onClick={() => setVariantId(v.id)}
                className={`px-4 py-2 rounded-xl text-sm font-medium border transition-colors ${
                  v.id === variant.id
                    ? 'bg-brown text-cream border-brown'
                    : 'bg-white text-brown/70 border-brown/15 hover:border-gold'
                }`}>
                {v.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Price */}
      <div className="flex items-baseline gap-3 mb-1">
        <span className="font-display text-3xl font-semibold text-brown">{formatPrice(variant.price)}</span>
        {variant.comparePrice && variant.comparePrice > variant.price && (
          <span className="text-brown/65 line-through text-lg">{formatPrice(variant.comparePrice)}</span>
        )}
      </div>
      <p className="text-sm text-brown/75 mb-6">{packLabel(variant)}</p>

      {outOfStock ? (
        <p className="text-sm font-semibold text-red-700 mb-6">Out of stock</p>
      ) : (
        <>
          {/* Quantity */}
          <div className="mb-6">
            <p className="text-sm font-semibold text-brown mb-2">Quantity</p>
            <div className="inline-flex items-center gap-2 bg-white rounded-xl border border-brown/15">
              <button onClick={() => setQty(q => Math.max(1, q - 1))} aria-label="Decrease quantity" className="p-3 hover:bg-cream rounded-l-xl transition-colors">
                <Minus className="w-4 h-4 text-brown" />
              </button>
              <span className="text-sm font-bold text-brown w-8 text-center" aria-live="polite" aria-label={`Quantity ${qty}`}>{qty}</span>
              <button onClick={() => setQty(q => Math.min(variant.stock, q + 1))} aria-label="Increase quantity" className="p-3 hover:bg-cream rounded-r-xl transition-colors">
                <Plus className="w-4 h-4 text-brown" />
              </button>
            </div>
          </div>

          <div ref={buttonsRef} className="flex flex-wrap gap-3">
            <button onClick={handleAddToCart} className="btn-secondary">
              <ShoppingBag className="w-4 h-4" /> Add to Cart
            </button>
            <button onClick={handleBuyNow} className="btn-primary">
              Buy Now
            </button>
          </div>

          {/* Delivery promise, next to the decision (matches the shipping policy) */}
          <ul className="mt-5 space-y-2 text-sm text-brown/75">
            <li className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-gold-deep flex-shrink-0" aria-hidden="true" />
              Baked to order, shipped within 24 hours
            </li>
            <li className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-gold-deep flex-shrink-0" aria-hidden="true" />
              <span>
                {freeShippingThreshold ? <>Free delivery above {formatPrice(freeShippingThreshold)} · </> : null}
                Delivered in 1–5 days.{' '}
                <Link href="/shipping-policy" className="underline underline-offset-2 hover:text-gold-deep">Details</Link>
              </span>
            </li>
          </ul>

          {/* Phone-only sticky buy bar */}
          <div
            className={`lg:hidden fixed inset-x-0 bottom-0 z-40 bg-white/95 backdrop-blur-md border-t border-gold/15 shadow-brand-lg px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] flex items-center gap-3 transition-transform duration-300 ${showBar ? 'translate-y-0' : 'translate-y-full'}`}
            aria-hidden={!showBar}
          >
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-brown truncate">{productName}</p>
              <p className="text-sm text-brown/75">{formatPrice(variant.price)}{qty > 1 ? ` × ${qty}` : ''}</p>
            </div>
            <button onClick={handleAddToCart} tabIndex={showBar ? 0 : -1} className="btn-secondary px-4 py-2.5" aria-label={`Add ${productName} to cart`}>
              <ShoppingBag className="w-4 h-4" />
            </button>
            <button onClick={handleBuyNow} tabIndex={showBar ? 0 : -1} className="btn-primary px-5 py-2.5">
              Buy Now
            </button>
          </div>
        </>
      )}
    </div>
  )
}
