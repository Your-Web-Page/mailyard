import type { Payload } from 'payload'

import { SendError } from './mail-error'
import { serializeEmail } from './resend'
import { recordServerSend, resolveSmtp } from './smtp'
import { createTransport } from './transport'
import { emitWebhookEvent } from './webhooks'
import { htmlToText, parseAddress } from './utils'

type EmailDoc = Record<string, any>

/**
 * Hands an already-persisted email to the configured SMTP relay, then records
 * the outcome and fans out webhook events. Recipient MX records are never
 * contacted directly.
 */
export async function deliverEmail(payload: Payload, email: EmailDoc): Promise<EmailDoc> {
  const domain = await resolveDomain(payload, email)
  const smtp = await resolveSmtp(payload, domain)
  const transport = createTransport(smtp)
  const text = email.text || (email.html ? htmlToText(email.html) : '')

  try {
    const info = await transport.sendMail({
      from: email.from,
      to: email.to,
      cc: email.cc?.length ? email.cc : undefined,
      bcc: email.bcc?.length ? email.bcc : undefined,
      replyTo: email.reply_to?.length ? email.reply_to : undefined,
      subject: email.subject ?? '',
      html: email.html || undefined,
      text: text || undefined,
      headers: sanitizeHeaders(email.headers),
      attachments: (email.attachments ?? []).map((attachment: Record<string, any>) => ({
        filename: attachment.filename,
        content: Buffer.from(attachment.content ?? '', 'base64'),
        contentType: attachment.content_type || undefined,
        cid: attachment.content_id || undefined,
      })),
      envelope: {
        from: email.fromAddress || parseAddress(email.from).email,
        to: [...(email.to ?? []), ...(email.cc ?? []), ...(email.bcc ?? [])].map(
          (address: string) => parseAddress(address).email,
        ),
      },
    })

    const rejected: string[] = Array.isArray(info?.rejected)
      ? info.rejected.map((item: unknown) => String(item))
      : []
    const bounced = rejected.length > 0

    const updated = await payload.update({
      collection: 'emails',
      id: email.id,
      data: {
        status: bounced ? 'bounced' : 'sent',
        lastEvent: bounced ? 'bounced' : 'sent',
        messageId: info.messageId ?? null,
        relayHost: smtp.label,
        ...(smtp.source === 'server' && smtp.id ? { smtpServer: String(smtp.id) } : {}),
        error: bounced ? `Relay rejected: ${rejected.join(', ')}` : null,
      },
      depth: 1,
      overrideAccess: true,
    })

    await recordEvent(payload, email.id, 'email.sent', {
      messageId: info.messageId,
      response: info.response,
      accepted: info.accepted,
      relay: smtp.label,
    })
    await recordServerSend(payload, smtp)

    const serialized = serializeEmail(updated as EmailDoc)
    await safeEmit(payload, 'email.sent', serialized)

    if (bounced) {
      const bounce = {
        bounce: { type: 'permanent', message: `Relay rejected ${rejected.join(', ')}` },
        rejected,
      }
      await recordEvent(payload, email.id, 'email.bounced', bounce)
      await safeEmit(payload, 'email.bounced', { ...serialized, ...bounce })
    }

    return updated as EmailDoc
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown SMTP error'
    const failed = await payload.update({
      collection: 'emails',
      id: email.id,
      data: {
        status: 'failed',
        lastEvent: 'failed',
        relayHost: smtp.label,
        ...(smtp.source === 'server' && smtp.id ? { smtpServer: String(smtp.id) } : {}),
        error: message.slice(0, 900),
      },
      depth: 1,
      overrideAccess: true,
    })

    await recordEvent(payload, email.id, 'email.failed', { error: message })
    await safeEmit(payload, 'email.failed', {
      ...serializeEmail(failed as EmailDoc),
      error: message,
    })
    throw new SendError(message)
  } finally {
    transport.close()
  }
}

async function resolveDomain(
  payload: Payload,
  email: EmailDoc,
): Promise<Record<string, any> | null> {
  if (email.domain && typeof email.domain === 'object') return email.domain
  if (email.domain) {
    try {
      return (await payload.findByID({
        collection: 'domains',
        id: email.domain,
        depth: 0,
        overrideAccess: true,
      })) as Record<string, any>
    } catch {
      return null
    }
  }
  const fromAddress = email.fromAddress || parseAddress(email.from ?? '').email
  const at = fromAddress.lastIndexOf('@')
  if (at === -1) return null
  const found = await payload.find({
    collection: 'domains',
    where: { name: { equals: fromAddress.slice(at + 1) } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return (found.docs[0] as Record<string, any> | undefined) ?? null
}

export { SendError }

export async function recordEvent(
  payload: Payload,
  emailId: string | number,
  type: string,
  data?: Record<string, unknown>,
  message?: string,
) {
  try {
    await payload.create({
      collection: 'email-events',
      data: {
        email: String(emailId),
        type,
        data: data ?? {},
        ...(message ? { message } : {}),
      },
      overrideAccess: true,
    })
  } catch (error) {
    payload.logger.error({ err: error }, `Failed to record ${type} event`)
  }
}

function sanitizeHeaders(headers: unknown): Record<string, string> | undefined {
  if (!headers || typeof headers !== 'object' || Array.isArray(headers)) return undefined
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(headers as Record<string, unknown>)) {
    if (typeof value !== 'string') continue
    // Never let callers override envelope/security-relevant headers.
    if (/^(bcc|cc|from|to|subject|content-length|content-type)$/i.test(key)) continue
    out[key] = value
  }
  return Object.keys(out).length ? out : undefined
}

/**
 * Webhook fan-out is fired after the SMTP handoff completes and is deliberately
 * not awaited: a slow subscriber must not add latency to /emails. Deliveries
 * still retry inside `emitWebhookEvent`.
 */
function safeEmit(payload: Payload, type: string, data: Record<string, unknown>) {
  void emitWebhookEvent(payload, type, data).catch((error) => {
    payload.logger.error({ err: error }, 'Webhook fan-out failed')
  })
}
