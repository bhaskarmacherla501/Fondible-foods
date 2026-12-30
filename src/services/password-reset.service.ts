import crypto from 'crypto'
import bcrypt from 'bcryptjs'
import prisma from '@/lib/prisma'
import { SITE_URL } from '@/lib/site'
import { clearFailures } from '@/lib/login-attempts'
import { NotificationService } from './notification.service'

// Password reset by emailed link. Tokens are stored only as SHA-256 hashes in
// the existing `otps` table (purpose "reset"), expire after 30 minutes and
// work once.

const TOKEN_TTL_MS     = 30 * 60 * 1000
const MAX_REQUESTS     = 3              // reset emails per address per TTL window
const hash = (token: string) => crypto.createHash('sha256').update(token).digest('hex')

export class PasswordResetError extends Error {}

/**
 * Emails a reset link if an account exists. Always resolves the same way so
 * callers can't tell whether an email is registered.
 */
export async function requestPasswordReset(rawEmail: string) {
  const email = rawEmail.trim().toLowerCase()

  const recent = await prisma.oTP.count({
    where: { email, purpose: 'reset', createdAt: { gte: new Date(Date.now() - TOKEN_TTL_MS) } },
  })
  if (recent >= MAX_REQUESTS) return

  const user = await prisma.user.findUnique({ where: { email } })
  if (!user) return

  const token = crypto.randomBytes(32).toString('base64url')
  await prisma.oTP.create({
    data: {
      userId:    user.id,
      email,
      code:      hash(token),
      purpose:   'reset',
      expiresAt: new Date(Date.now() + TOKEN_TTL_MS),
    },
  })

  const link = `${SITE_URL}/reset-password?email=${encodeURIComponent(email)}&token=${token}`
  await NotificationService.sendEmail(email, 'Reset your Fondible password', `
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#2C1810">
      <h2 style="margin-bottom:8px">Reset your password</h2>
      <p>Hi ${user.name ? escapeHtml(user.name) : 'there'},</p>
      <p>We received a request to reset the password for your Fondible account.
         This link works once and expires in 30 minutes.</p>
      <p style="margin:28px 0">
        <a href="${link}" style="background:#2C1810;color:#fff;padding:12px 24px;border-radius:999px;text-decoration:none;font-weight:600">
          Choose a new password
        </a>
      </p>
      <p style="font-size:13px;color:#7a6a63">If you didn't ask for this, you can ignore this email — your password won't change.</p>
    </div>`)
}

export async function resetPassword(rawEmail: string, token: string, newPassword: string) {
  const email = rawEmail.trim().toLowerCase()
  const invalid = new PasswordResetError('This reset link is invalid or has expired. Please request a new one.')

  const record = await prisma.oTP.findFirst({
    where: { email, purpose: 'reset', code: hash(token), used: false, expiresAt: { gt: new Date() } },
  })
  if (!record?.userId) throw invalid

  // Claim the token atomically so it can only be used once.
  const claimed = await prisma.oTP.updateMany({ where: { id: record.id, used: false }, data: { used: true } })
  if (claimed.count === 0) throw invalid

  await prisma.$transaction([
    prisma.user.update({
      where: { id: record.userId },
      data:  { passwordHash: await bcrypt.hash(newPassword, 12) },
    }),
    // Any other outstanding reset links for this account stop working.
    prisma.oTP.updateMany({ where: { email, purpose: 'reset', used: false }, data: { used: true } }),
  ])
  await clearFailures('password_fail', email)
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
}
