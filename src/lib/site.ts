// The one public address of the shop. Used for the sitemap, robots.txt,
// share images and links in emails/WhatsApp messages.
// Deliberately not NEXT_PUBLIC_APP_URL: in production that variable points at
// the *.vercel.app address, which redirects and must never be advertised.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://fondible.in').replace(/\/$/, '')

// FSSAI registration number. Shown in the footer (every page), on product
// pages and in the Terms, as FSSAI expects for food sold online.
export const FSSAI_NUMBER = '23626029003021'
