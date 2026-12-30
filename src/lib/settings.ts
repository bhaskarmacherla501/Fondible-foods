import prisma from '@/lib/prisma'
import { storefrontCache } from '@/lib/cache'

/** Uncached read: use where an out-of-date value would be wrong (pricing, admin). */
export async function getStoreSettingsFresh() {
  const existing = await prisma.storeSetting.findFirst()
  if (existing) return existing
  return prisma.storeSetting.create({ data: {} })
}

/**
 * Cached read for page rendering. Saving settings in admin clears the cache
 * (see api/settings/store), so changes still take effect immediately.
 */
export const getStoreSettings = storefrontCache(getStoreSettingsFresh, 'store-settings')
