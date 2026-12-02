import { attachmentDownloadUrl, attachmentIdFor } from './attachments'

/**
 * Serializers that turn Payload documents into the exact JSON shapes the
 * Resend API returns. Every `id` here is the Resend-style UUID stored in
 * `resendId` — Payload's internal ObjectId never leaks.
 */

type Doc = Record<string, any>

const iso = (value?: string | null) => (value ? new Date(value).toISOString() : null)

/**
 * Resend's Email object. `last_event` is an unprefixed enum and `tags` is a
 * `{ name, value }[]`, exactly as in resend-openapi.
 */
export function serializeEmail(doc: Doc) {
  return {
    object: 'email',
    id: doc.resendId,
    message_id: doc.messageId ?? null,
    to: docsToStrings(doc.to),
    from: doc.from,
    created_at: iso(doc.createdAt),
    subject: doc.subject ?? '',
    html: doc.html ?? null,
    text: doc.text ?? null,
    bcc: docsToStrings(doc.bcc),
    cc: docsToStrings(doc.cc),
    reply_to: docsToStrings(doc.reply_to),
    last_event: lastEventFor(doc),
    scheduled_at: doc.scheduledAt ? iso(doc.scheduledAt) : null,
    tags: tagsToArray(doc.tags),
    headers: doc.headers ?? {},
  }
}

export function serializeEmailDebug(doc: Doc) {
  return {
    ...serializeEmail(doc),
    status: doc.status,
    relay: doc.relayHost ?? null,
    error: doc.error ?? null,
    attachments: (doc.attachments ?? []).map((attachment: Doc, index: number) => ({
      id: `${doc.resendId}_${index}`,
      filename: attachment.filename,
      content_type: attachment.content_type ?? 'application/octet-stream',
      size: attachment.size ?? 0,
    })),
  }
}

/** Resend's EmailAttachment, with a signed download URL instead of an S3 key. */
export function serializeAttachment(emailResendId: string, attachment: Doc, index: number) {
  const id = attachmentIdFor(emailResendId, index)
  const { download_url, expires_at } = attachmentDownloadUrl(emailResendId, id)
  return {
    object: 'attachment',
    id,
    filename: attachment.filename,
    content_type: attachment.content_type || 'application/octet-stream',
    size: attachment.size ?? 0,
    content_id: attachment.content_id ?? null,
    content_disposition: 'attachment',
    download_url,
    expires_at,
  }
}

export function serializeDomain(doc: Doc) {
  return {
    object: 'domain',
    id: doc.resendId,
    name: doc.name,
    status: doc.status,
    created_at: iso(doc.createdAt),
    region: doc.region ?? 'us-east-1',
    capabilities: {
      sending: doc.capabilities?.sending ?? 'enabled',
      receiving: doc.capabilities?.receiving ?? 'disabled',
    },
    // Native extension: which admin-managed SMTP server this domain sends through.
    smtp_server: doc.smtpServer?.id ?? doc.smtpServer ?? null,
    records: (doc.records ?? []).map((record: Doc) => ({
      record: record.record,
      name: record.name,
      value: record.value,
      type: record.type,
      ttl: record.ttl,
      status: record.status,
      ...(typeof record.priority === 'number' ? { priority: record.priority } : {}),
    })),
  }
}

export function serializeApiKey(doc: Doc) {
  return {
    id: doc.resendId,
    name: doc.name,
    created_at: iso(doc.createdAt),
    permission: doc.permission ?? 'full_access',
    domain_id: doc.domain?.resendId ?? null,
    preview: doc.preview ?? null,
    last_used_at: iso(doc.lastUsedAt),
  }
}

export function serializeAudience(doc: Doc) {
  return {
    object: 'audience',
    id: doc.resendId,
    name: doc.name,
    created_at: iso(doc.createdAt),
  }
}

export function serializeContact(doc: Doc) {
  return {
    object: 'contact',
    id: doc.resendId,
    audience_id: doc.audience?.resendId ?? null,
    email: doc.email,
    first_name: doc.first_name ?? '',
    last_name: doc.last_name ?? '',
    unsubscribed: Boolean(doc.unsubscribed),
    created_at: iso(doc.createdAt),
    properties: doc.properties ?? {},
  }
}

export function serializeBroadcast(doc: Doc) {
  return {
    object: 'broadcast',
    id: doc.resendId,
    name: doc.name,
    audience_id: doc.audience?.resendId ?? null,
    status: doc.status,
    created_at: iso(doc.createdAt),
    scheduled_at: doc.scheduledAt ? iso(doc.scheduledAt) : null,
    sent_at: doc.sentAt ? iso(doc.sentAt) : null,
    from: doc.from ?? null,
    subject: doc.subject ?? null,
    preview_text: doc.preview_text ?? null,
    reply_to: docsToStrings(doc.reply_to),
    html: doc.html ?? null,
    text: doc.text ?? null,
  }
}

export function serializeWebhook(doc: Doc, options: { includeSecret?: boolean } = {}) {
  return {
    object: 'webhook',
    id: doc.resendId,
    created_at: iso(doc.createdAt),
    endpoint: doc.endpoint,
    events: docsToStrings(doc.events),
    status: doc.status,
    ...(options.includeSecret && doc.signingSecret ? { signing_secret: doc.signingSecret } : {}),
  }
}

export function serializeWebhookEvent(doc: Doc) {
  return {
    object: 'webhook_event',
    id: doc.eventId,
    type: doc.eventType,
    created_at: iso(doc.createdAt),
    status: doc.status,
    payload: doc.payload ?? null,
  }
}

export function serializeDeliveryAttempt(doc: Doc) {
  return {
    object: 'webhook_event_attempt',
    id: doc.id,
    status: doc.status === 'success' ? 'success' : doc.status === 'failed' ? 'failed' : 'attempting',
    response_status: doc.responseStatus ?? null,
    response: doc.responseBody ?? null,
    sent_at: iso(doc.createdAt),
  }
}

export function serializeLog(doc: Doc) {
  return {
    object: 'log',
    id: doc.id,
    created_at: iso(doc.createdAt),
    method: doc.method,
    endpoint: doc.endpoint,
    response_status: doc.statusCode,
    user_agent: doc.userAgent ?? null,
  }
}

/** Resend's `last_event` values are unprefixed (`sent`, not `email.sent`). */
export function lastEventFor(doc: Doc): string {
  const raw = doc.lastEvent ?? statusToLastEvent(doc.status)
  return String(raw).replace(/^email\./, '')
}

export function statusToLastEvent(status?: string | null): string {
  switch (status) {
    case 'scheduled':
      return 'scheduled'
    case 'sent':
      return 'sent'
    case 'delivered':
      return 'delivered'
    case 'delivery_delayed':
      return 'delivery_delayed'
    case 'bounced':
      return 'bounced'
    case 'complained':
      return 'complained'
    case 'failed':
      return 'failed'
    case 'canceled':
      return 'canceled'
    default:
      return 'queued'
  }
}

/** `tags` is stored as an object but serialized as Resend's `[{ name, value }]`. */
export function tagsToArray(tags: unknown): { name: string; value: string }[] {
  if (Array.isArray(tags)) {
    return tags
      .filter((tag): tag is { name: string; value: string } => Boolean(tag?.name))
      .map((tag) => ({ name: String(tag.name), value: String(tag.value ?? '') }))
  }
  if (tags && typeof tags === 'object') {
    return Object.entries(tags as Record<string, unknown>).map(([name, value]) => ({
      name,
      value: String(value ?? ''),
    }))
  }
  return []
}

function docsToStrings(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string')
  if (typeof value === 'string' && value) return [value]
  return []
}
