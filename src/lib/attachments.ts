import { createHmac, timingSafeEqual } from 'node:crypto'

import { getAppUrl } from './env'

/** Download links stay valid for a week, like Resend's. */
export const ATTACHMENT_URL_TTL_MS = 7 * 24 * 60 * 60 * 1000

function secret(): string {
  return process.env.PAYLOAD_SECRET || 'mailyard-insecure-development-secret'
}

export function attachmentIdFor(emailResendId: string, index: number): string {
  return `${emailResendId}_${index}`
}

export function attachmentIndex(emailResendId: string, attachmentId: string): number | null {
  const prefix = `${emailResendId}_`
  if (!attachmentId.startsWith(prefix)) return null
  const raw = attachmentId.slice(prefix.length)
  if (!/^\d+$/.test(raw)) return null
  return Number(raw)
}

export function signAttachment(
  emailResendId: string,
  attachmentId: string,
  expires: number,
): string {
  return createHmac('sha256', secret())
    .update(`${emailResendId}.${attachmentId}.${expires}`)
    .digest('hex')
}

export function verifyAttachmentSignature(
  emailResendId: string,
  attachmentId: string,
  expires: number,
  signature: string,
): boolean {
  if (!Number.isFinite(expires) || expires < Date.now() || !signature) return false
  const expected = signAttachment(emailResendId, attachmentId, expires)
  const provided = Buffer.from(signature)
  const wanted = Buffer.from(expected)
  return provided.length === wanted.length && timingSafeEqual(provided, wanted)
}

export function attachmentDownloadUrl(
  emailResendId: string,
  attachmentId: string,
  expires = Date.now() + ATTACHMENT_URL_TTL_MS,
): { download_url: string; expires_at: string } {
  const base = getAppUrl()
  const signature = signAttachment(emailResendId, attachmentId, expires)
  return {
    download_url: `${base}/emails/${emailResendId}/attachments/${attachmentId}/download?expires=${expires}&signature=${signature}`,
    expires_at: new Date(expires).toISOString(),
  }
}