import { unstable_cache, revalidateTag } from 'next/cache'

// Public pages (home, shop, product, blog, footer, SEO and store settings)
// read the database through this cache instead of on every visit.
// Every admin change and every order (stock) clears it via
// revalidateStorefront(), so edits still show up immediately; the 5-minute
// expiry is only a safety net.

const STOREFRONT_TAG = 'storefront'
const MAX_AGE_SECONDS = 300

// unstable_cache stores results as JSON, which would turn Prisma Date fields
// into strings. Serialize ourselves so Dates come back as Dates.
const DATE_KEY = '__date__'

function serialize(value: unknown): string {
  return JSON.stringify(value, function (this: Record<string, unknown>, key, v) {
    const original = this[key]
    return original instanceof Date ? { [DATE_KEY]: original.toISOString() } : v
  })
}

function deserialize<T>(text: string): T {
  return JSON.parse(text, (_key, v) =>
    v && typeof v === 'object' && DATE_KEY in v && Object.keys(v).length === 1
      ? new Date(v[DATE_KEY])
      : v
  ) as T
}

/**
 * Wraps a database read for public pages. `key` must be unique per function;
 * the call's arguments are added to the cache key automatically.
 */
export function storefrontCache<A extends unknown[], R>(
  fn: (...args: A) => Promise<R>,
  key: string,
): (...args: A) => Promise<R> {
  const cached = unstable_cache(
    async (...args: A) => serialize(await fn(...args)),
    ['storefront', key],
    { revalidate: MAX_AGE_SECONDS, tags: [STOREFRONT_TAG] },
  )
  return async (...args: A) => deserialize<R>(await cached(...args))
}

/** Call after any change to products, stock, banners, blogs or settings. */
export function revalidateStorefront() {
  try {
    revalidateTag(STOREFRONT_TAG)
  } catch (err) {
    // Outside a Next.js request (e.g. the seed script) there's nothing to clear.
    console.warn('revalidateStorefront skipped:', (err as Error).message)
  }
}
