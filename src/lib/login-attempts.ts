import prisma from '@/lib/prisma'

// Brute-force protection for sign-in. Failed attempts are recorded as rows in
// the existing `otps` table under dedicated purposes, so no schema migration
// is needed. (For high traffic, move this to Redis / Upstash.)

const WINDOW_MS = 15 * 60 * 1000

const LIMITS = {
  otp_fail:      5,   // wrong OTP guesses per phone per window
  password_fail: 10,  // wrong passwords per email per window
} as const

type Kind = keyof typeof LIMITS

function where(kind: Kind, key: string) {
  return {
    purpose:   kind,
    ...(kind === 'otp_fail' ? { phone: key } : { email: key }),
    createdAt: { gte: new Date(Date.now() - WINDOW_MS) },
  }
}

export async function isLockedOut(kind: Kind, key: string) {
  return (await prisma.oTP.count({ where: where(kind, key) })) >= LIMITS[kind]
}

export async function recordFailure(kind: Kind, key: string) {
  await prisma.oTP.create({
    data: {
      purpose:   kind,
      code:      '',
      used:      true,
      expiresAt: new Date(Date.now() + WINDOW_MS),
      ...(kind === 'otp_fail' ? { phone: key } : { email: key }),
    },
  })
}

export async function clearFailures(kind: Kind, key: string) {
  await prisma.oTP.deleteMany({ where: { purpose: kind, ...(kind === 'otp_fail' ? { phone: key } : { email: key }) } })
}
