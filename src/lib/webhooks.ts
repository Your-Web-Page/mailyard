import { createHmac, randomUUID } from 'node:crypto'

import type { Payload } from 'payload'

import { invalidField } from './api/errors'
import { newId, newWebhookSecret } from './crypto'
import { parseOutboundUrl } from './url-policy'

type WebhookDoc = Record<string, any>

export type WebhookEvent = {
  type: string
  created_at: string
  data: Record<string, unknown>
}

/**
 * Emits an event to every enabled webhook subscribed to it. Deliveries never
 * throw into the caller (a dead subscriber must not fail a send).
 */
export async function emitWebhookEvent(
  payload: Payload,
  type: string,
  data: Record<string, any>,
): Promise<void> {
  const hooks = await payload.find({
    collection: 'webhooks',
    where: {
      and: [{ status: { equals: 'enabled' } }, { events: { in: [type] } }],
    },
    limit: 100,
    depth: 0,
    overrideAccess: true,
  })

  if (!hooks.docs.length) return

  const event: WebhookEvent = {
    type,
    created_at: new Date().toISOString(),
    data,
  }

  for (const hook of hooks.docs) {
    await deliverToWebhook(payload, hook as WebhookDoc, event)
  }
}

/**
 * Webhook endpoints are called by the server, so plain HTTP to arbitrary hosts
 * is an SSRF vector. HTTPS is required; loopback HTTP is allowed in development.
 */
export function assertWebhookEndpoint(value: string): string {
  const url = parseOutboundUrl(value)
  if (!url) throw invalidField('endpoint', 'Use an HTTPS URL.')
  return url.toString()
}

/** Removing an endpoint also removes its delivery history. */
export async function deleteWebhookAndDeliveries(
  payload: Payload,
  hook: Record<string, any>,
): Promise<void> {
  const deliveries = await payload.find({
    collection: 'webhook-deliveries',
    where: { webhook: { equals: hook.id } },
    limit: 1000,
    depth: 0,
    overrideAccess: true,
  })

  for (const delivery of deliveries.docs) {
    await payload.delete({
      collection: 'webhook-deliveries',
      id: delivery.id,
      overrideAccess: true,
    })
  }

  await payload.delete({ collection: 'webhooks', id: hook.id, overrideAccess: true })
}

/**
 * Posts one event to one endpoint. Retries network errors and 5xx responses up
 * to the workspace limit (Settings → webhook retries); 4xx responses are final.
 */
export async function deliverToWebhook(
  payload: Payload,
  hook: WebhookDoc,
  event: WebhookEvent,
  options: { eventId?: string } = {},
): Promise<{ ok: boolean; status?: number; body?: string; error?: string; attempts: number }> {
  const eventId = options.eventId ?? `msg_${randomUUID().replace(/-/g, '')}`
  const body = JSON.stringify(event)
  const timestamp = Math.floor(Date.now() / 1000).toString()
  const signature = signPayload(hook.signingSecret ?? '', eventId, timestamp, body)
  const webhookId = hook.id

  let maxAttempts = 1
  try {
    const settings = await payload.findGlobal({ slug: 'settings', depth: 0, overrideAccess: true })
    maxAttempts = 1 + Math.max(0, Math.min(5, Number(settings?.webhookRetries ?? 2)))
  } catch {
    maxAttempts = 3
  }

  const delivery = await payload.create({
    collection: 'webhook-deliveries',
    data: {
      webhook: webhookId,
      eventId,
      eventType: event.type,
      payload: event as unknown as Record<string, unknown>,
      status: 'pending',
      attempts: 0,
    },
    overrideAccess: true,
  })

  let attempt = 0
  let lastStatus: number | undefined
  let lastBody = ''
  let lastError: string | undefined

  while (attempt < maxAttempts) {
    attempt += 1
    try {
      const response = await fetch(hook.endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'user-agent': 'Mailyard-Webhooks/1.0',
          'svix-id': eventId,
          'svix-timestamp': timestamp,
          'svix-signature': `v1,${signature}`,
        },
        body,
        signal: AbortSignal.timeout(8_000),
      })

      lastStatus = response.status
      lastBody = (await response.text().catch(() => '')).slice(0, 2000)
      lastError = response.ok ? undefined : `HTTP ${response.status}`

      if (response.ok) break
      // A 4xx means the payload/endpoint is wrong — retrying cannot help.
      if (response.status < 500) break
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'Webhook request failed'
    }

    if (attempt < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, 250 * attempt))
    }
  }

  const ok = Boolean(lastStatus && lastStatus >= 200 && lastStatus < 300)

  await payload.update({
    collection: 'webhook-deliveries',
    id: delivery.id,
    data: {
      status: ok ? 'success' : 'failed',
      attempts: attempt,
      responseStatus: lastStatus ?? null,
      responseBody: lastBody,
      error: ok ? null : (lastError ?? 'Delivery failed').slice(0, 500),
    },
    overrideAccess: true,
  })

  await payload.update({
    collection: 'webhooks',
    id: webhookId,
    data: { lastTriggeredAt: new Date().toISOString() },
    overrideAccess: true,
  })

  return { ok, status: lastStatus, body: lastBody, error: lastError, attempts: attempt }
}

/**
 * The single owner of webhook creation. The signing secret is returned exactly
 * once; both POST /webhooks and /admin/webhooks/new call this.
 */
export async function createWebhookRecord(
  payload: Payload,
  input: { endpoint: string; events: string[]; description?: string },
) {
  const secret = newWebhookSecret()
  const doc = await payload.create({
    collection: 'webhooks',
    data: {
      resendId: newId(),
      endpoint: input.endpoint,
      events: input.events,
      status: 'enabled',
      signingSecret: secret,
      description: input.description ?? '',
    },
    overrideAccess: true,
  })

  return { doc: doc as WebhookDoc, secret }
}

/**
 * Svix-compatible signature: base64(HMAC-SHA256(base64Secret, `${id}.${timestamp}.${body}`)).
 */
export function signPayload(
  secret: string,
  eventId: string,
  timestamp: string,
  body: string,
): string {
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64')
  return createHmac('sha256', key).update(`${eventId}.${timestamp}.${body}`).digest('base64')
}
