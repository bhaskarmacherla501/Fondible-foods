'use client'
import Link from 'next/link'
import Image from 'next/image'
import { ShoppingBag, Star } from 'lucide-react'
import { useCartStore } from '@/store/cart.store'
import { formatPrice, packLabel } from '@/lib/utils'

interface ProductCardData {
  id: string
  name: string
  slug: string
  shortDesc?: string | null
  images: string[]
  isBestseller: boolean
  isNew: boolean
  averageRating: number
  reviewCount: number
  variants: { id: string; name: string; price: number; stock: number; weight?: number | null }[]
}

export function ProductCard({ product }: { product: ProductCardData }) {
  const addItem = useCartStore(s => s.addItem)
  const variant = product.variants[0]

  return (
    <div className="card-base card-hover overflow-hidden group">
      <Link href={`/shop/${product.slug}`} className="block relative aspect-square bg-cream-dark overflow-hidden">
        {product.images[0] && (
          <Image src={product.images[0]} alt={product.name} fill sizes="(min-width: 1280px) 25vw, (min-width: 1024px) 33vw, 50vw"
            className="object-cover group-hover:scale-105 transition-transform duration-500" />
        )}
        {product.isBestseller && <span className="badge-gold absolute top-2 left-2 sm:top-3 sm:left-3">Bestseller</span>}
        {product.isNew && <span className="badge-brown absolute top-2 right-2 sm:top-3 sm:right-3">New</span>}
      </Link>
      <div className="p-3 sm:p-5">
        <Link href={`/shop/${product.slug}`}>
          <h3 className="product-card-title text-brown mb-1 leading-snug">{product.name}</h3>
        </Link>
        {product.shortDesc && <p className="product-card-meta text-brown/75 mb-3 line-clamp-2 hidden sm:block">{product.shortDesc}</p>}
        {/* Only show ratings once real reviews exist: "0.0 (0)" reads as "nobody buys this" */}
        {product.reviewCount > 0 && (
          <div className="flex items-center gap-1 mb-3 text-xs text-brown/70">
            <Star className="w-3.5 h-3.5 text-gold fill-gold" aria-hidden="true" />
            {product.averageRating.toFixed(1)} ({product.reviewCount})
          </div>
        )}
        <div className="flex items-end justify-between gap-2">
          <span>
            <span className="block font-display text-lg sm:text-xl font-semibold text-brown">
              {variant ? formatPrice(variant.price) : '—'}
            </span>
            {variant && <span className="block text-2xs text-brown/70 leading-tight">{packLabel(variant)}</span>}
          </span>
          {variant && (
            <button
              onClick={() => addItem({
                productId: product.id, variantId: variant.id, name: product.name,
                variantName: variant.name, price: variant.price,
                image: product.images[0] ?? '', stock: variant.stock,
              })}
              disabled={variant.stock <= 0}
              className="flex-shrink-0 w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center rounded-xl bg-brown text-cream hover:bg-gold transition-colors disabled:opacity-40 disabled:hover:bg-brown"
              aria-label={`Add ${product.name} to cart`}
            >
              <ShoppingBag className="w-4 h-4" />
            </button>
          )}
        </div>
        {variant && variant.stock <= 0 && (
          <p className="text-xs text-red-700 mt-2">Out of stock</p>
        )}
      </div>
    </div>
  )
}
