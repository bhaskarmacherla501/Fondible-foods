import Link from 'next/link'
import { ProductCard } from '@/components/shop/ProductCard'

type FeaturedProduct = Parameters<typeof ProductCard>[0]['product']

// Four fills one desktop row (4 columns) and two phone rows (2 columns),
// so no card is left alone on its own row. "View All Products" covers the rest.
const MAX_FEATURED = 4

export function FeaturedProducts({ products }: { products: FeaturedProduct[] }) {
  if (products.length === 0) return null

  return (
    <section className="page-container py-16 sm:py-20">
      <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-12">
        <span className="section-label">Bestsellers</span>
        <h2 className="section-title text-brown mt-2">Our Featured Cookies</h2>
      </div>

      <div className="product-grid">
        {products.slice(0, MAX_FEATURED).map(p => <ProductCard key={p.id} product={p} />)}
      </div>

      <div className="text-center mt-10 sm:mt-12">
        <Link href="/shop" className="btn-secondary">View All Products</Link>
      </div>
    </section>
  )
}
