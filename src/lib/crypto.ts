import { createHash, randomBytes, randomUUID } from 'node:crypto'

/** Resend-style API tokens: `re_` + 48 hex characters. */
export function newApiToken(): string {
  return `re_${randomBytes(24).toString('hex')}`
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

/** Non-reversible display form, e.g. `re_9f3c8a1b…`. */
export function previewToken(token: string): string {
  return `${token.slice(0, 11)}…`
}

/** Webhook secrets in the Svix-compatible `whsec_` format. */
export function newWebhookSecret(): string {
  return `whsec_${randomBytes(24).toString('base64')}`
}

export function newId(): string {
  return randomUUID()
}
