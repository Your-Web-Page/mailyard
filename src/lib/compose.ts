import type { Payload } from 'payload'

import { ApiError } from './api/errors'
import { newId } from './crypto'
import { getAppUrl } from './env'
import { workspaceSettings } from './smtp'
import { parseOutboundUrl } from './url-policy'
import {
  domainOf,
  isValidEmail,
  normalizeRecipients,
  normalizeTags,
  parseAddress,
  parseScheduledAt,
} from './utils'

const MAX_RECIPIENTS = 50
// Resend allows 40MB, but base64 lives inside the email's MongoDB document and
// BSON documents top out at 16MB, so 8MB is the largest honest cap here.
const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024

export type AttachmentInput = {
  filename: string
  content: string
  content_type?: string
  content_id?: string
  size?: number
}

export type SendEmailInput = {
  from: string
  to: string | string[]
  cc?: string | string[] | null
  bcc?: string | string[] | null
  reply_to?: string | string[] | null
  subject: string
  html?: string | null
  text?: string | null
  headers?: Record<string, string> | null
  tags?: unknown
  attachments?: AttachmentInput[] | null
  scheduled_at?: string | null
  idempotencyKey?: string
  apiKeyName?: string
  broadcastId?: string | number
}

export type PreparedEmail = {
  doc: Record<string, any>
  domain: Record<string, any> | null
  scheduled: boolean
}

export async function prepareEmailForSend(
  payload: Payload,
  input: SendEmailInput,
): Promise<PreparedEmail> {
  const from = typeof input.from === 'string' ? input.from.trim() : ''
  if (!from) throw new ApiError(422, 'missing_required_field', 'Missing `from` field')
  const parsedFrom = parseAddress(from)
  if (!isValidEmail(parsedFrom.email)) throw new ApiError(422, 'validation_error', 'Invalid `from` field.')

  if (input.to == null || (Array.isArray(input.to) && input.to.length === 0)) {
    throw new ApiError(422, 'missing_required_field', 'Missing `to` field')
  }
  const to = normalizeRecipients(input.to)
  if (!to || to.length === 0) throw new ApiError(422, 'validation_error', 'Invalid `to` field.')
  if (to.length > MAX_RECIPIENTS) {
    throw new ApiError(422, 'validation_error', 'Invalid `to` field. Max 50 recipients allowed.')
  }

  const cc = normalizeRecipients(input.cc)
  if (cc === null) throw new ApiError(422, 'validation_error', 'Invalid `cc` field.')
  const bcc = normalizeRecipients(input.bcc)
  if (bcc === null) throw new ApiError(422, 'validation_error', 'Invalid `bcc` field.')
  const replyTo = normalizeRecipients(input.reply_to)
  if (replyTo === null) throw new ApiError(422, 'validation_error', 'Invalid `reply_to` field.')

  const subject = typeof input.subject === 'string' ? input.subject : ''
  if (input.subject == null) {
    throw new ApiError(422, 'missing_required_field', 'Missing `subject` field')
  }

  const tags = normalizeTags(input.tags)
  if (tags === null) throw new ApiError(422, 'validation_error', 'Invalid `tags` field.')

  const headers = normalizeHeaders(input.headers)
  if (headers === null) throw new ApiError(422, 'validation_error', 'Invalid `headers` field.')

  const attachments = await normalizeAttachments(input.attachments)
  if (attachments === null) {
    throw new ApiError(422, 'validation_error', 'Invalid `attachments` field.')
  }

  let scheduledFor: Date | null = null
  if (input.scheduled_at) {
    scheduledFor = parseScheduledAt(input.scheduled_at)
    if (!scheduledFor) {
      throw new ApiError(422, 'validation_error', 'Invalid `scheduled_at` field.')
    }
  }
  const scheduled = Boolean(scheduledFor && scheduledFor.getTime() > Date.now() + 1000)

  if (input.idempotencyKey && (input.idempotencyKey.length < 1 || input.idempotencyKey.length > 256)) {
    throw new ApiError(
      400,
      'invalid_idempotency_key',
      'Idempotency keys, if present, must have between 1 and 256 characters.',
    )
  }

  const settings = await workspaceSettings(payload)
  const domainName = domainOf(parsedFrom.email)
  const domainResult = await payload.find({
    collection: 'domains',
    where: { name: { equals: domainName } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const domain = (domainResult.docs[0] as Record<string, any> | undefined) ?? null

  if (!settings.relaxDomainCheck) {
    if (!domain) {
      throw domainNotVerified(domainName)
    }
    if (domain.status !== 'verified' && domain.status !== 'partially_verified') {
      throw domainNotVerified(domainName)
    }
  }

  if (domain?.capabilities?.sending === 'disabled') {
    throw new ApiError(403, 'validation_error', `Sending is disabled for the ${domainName} domain.`)
  }

  const now = new Date().toISOString()
  const doc = await payload.create({
    collection: 'emails',
    data: {
      resendId: newId(),
      from,
      fromAddress: parsedFrom.email,
      to,
      cc,
      bcc,
      reply_to: replyTo,
      subject,
      html: input.html ?? '',
      text: input.text ?? '',
      headers: headers ?? {},
      tags: tags ?? {},
      attachments,
      status: scheduled ? 'scheduled' : 'queued',
      lastEvent: scheduled ? 'scheduled' : 'queued',
      scheduledAt: scheduledFor ? scheduledFor.toISOString() : null,
      domain: domain?.id ?? null,
      broadcast: input.broadcastId ? String(input.broadcastId) : null,
      idempotencyKey: input.idempotencyKey ?? null,
      apiKeyName: input.apiKeyName ?? null,
      request: {
        from,
        to,
        cc,
        bcc,
        reply_to: replyTo,
        subject,
        tags,
        headers,
        scheduled_at: input.scheduled_at ?? null,
        broadcast_id: input.broadcastId ?? null,
        received_at: now,
      },
    },
    depth: 0,
    overrideAccess: true,
  })

  if (scheduled) {
    // Fire-and-forget: subscribers hear about the schedule, the API stays fast.
    void (async () => {
      const [{ emitWebhookEvent }, { serializeEmail }] = await Promise.all([
        import('./webhooks'),
        import('./resend'),
      ])
      await emitWebhookEvent(payload, 'email.scheduled', serializeEmail(doc as Record<string, any>))
    })().catch(() => undefined)
  }

  return { doc: doc as Record<string, any>, domain, scheduled }
}

/** Persists and (unless scheduled) delivers an email. Returns the stored doc. */
export async function sendEmail(payload: Payload, input: SendEmailInput) {
  if (input.idempotencyKey) {
    const existing = await payload.find({
      collection: 'emails',
      where: { idempotencyKey: { equals: input.idempotencyKey } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    if (existing.docs[0]) {
      return { doc: existing.docs[0] as Record<string, any>, deduped: true }
    }
  }

  const { doc, scheduled } = await prepareEmailForSend(payload, input)

  if (scheduled) return { doc, deduped: false }

  const { deliverEmail } = await import('./deliver')
  const delivered = await deliverEmail(payload, doc)
  return { doc: delivered, deduped: false }
}

export function domainNotVerified(domain: string): ApiError {
  const base = getAppUrl()
  return new ApiError(
    403,
    'validation_error',
    `The ${domain} domain is not verified. Add and verify it under ${base}/admin/collections/domains`,
  )
}

function normalizeHeaders(value: unknown): Record<string, string> | null {
  if (value == null) return {}
  if (typeof value !== 'object' || Array.isArray(value)) return null
  const out: Record<string, string> = {}
  for (const [key, headerValue] of Object.entries(value as Record<string, unknown>)) {
    if (typeof headerValue !== 'string') return null
    out[key] = headerValue
  }
  return out
}

async function normalizeAttachments(value: unknown): Promise<AttachmentInput[] | null> {
  if (value == null) return []
  if (!Array.isArray(value)) return null

  const out: AttachmentInput[] = []

  for (const item of value) {
    if (!item || typeof item !== 'object') return null
    const record = item as Record<string, unknown>

    let filename = typeof record.filename === 'string' ? record.filename : ''
    let content = typeof record.content === 'string' ? record.content : ''
    let contentType = typeof record.content_type === 'string' ? record.content_type : undefined

    // Resend also accepts `path`: a hosted file the API downloads and stores.
    if (!content && typeof record.path === 'string' && record.path) {
      const url = parseOutboundUrl(record.path)
      if (!url) throw invalidAttachment()

      let response: Response
      try {
        response = await fetch(url, { signal: AbortSignal.timeout(10_000) })
      } catch {
        throw invalidAttachment()
      }
      if (!response.ok) throw invalidAttachment()

      const declared = Number(response.headers.get('content-length') || 0)
      if (declared > MAX_ATTACHMENT_BYTES) throw invalidAttachment('Max 8MB total.')

      const buffer = Buffer.from(await response.arrayBuffer())
      if (buffer.byteLength > MAX_ATTACHMENT_BYTES) throw invalidAttachment('Max 8MB total.')

      content = buffer.toString('base64')
      contentType = contentType || response.headers.get('content-type') || undefined
      if (!filename) {
        const last = decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() || '')
        filename = last || 'attachment'
      }
    }

    if (!filename || !content) return null

    out.push({
      filename,
      content,
      content_type: contentType,
      content_id: typeof record.content_id === 'string' ? record.content_id : undefined,
      size: Buffer.from(content, 'base64').byteLength,
    })
  }

  const total = out.reduce((sum, attachment) => sum + (attachment.size ?? 0), 0)
  if (total > MAX_ATTACHMENT_BYTES) {
    throw invalidAttachment('Max 8MB total.')
  }

  return out
}

function invalidAttachment(detail?: string): ApiError {
  return new ApiError(
    422,
    'validation_error',
    `Invalid \`attachments\` field.${detail ? ` ${detail}` : ''}`,
  )
}
