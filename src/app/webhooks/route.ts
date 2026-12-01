import type { NextRequest } from 'next/server'

import { invalidField } from '@/lib/api/errors'
import { listResponse, paginate } from '@/lib/api/list'
import { optionsResponse, withApi } from '@/lib/api/response'
import { readJson, requireString } from '@/lib/api/validate'
import { WEBHOOK_EVENTS } from '@/lib/events'
import { serializeWebhook } from '@/lib/resend'
import { assertWebhookEndpoint, createWebhookRecord } from '@/lib/webhooks'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export function OPTIONS() {
  return optionsResponse()
}

export function validateEndpoint(value: string): string {
  return assertWebhookEndpoint(value)
}

export function validateEvents(value: unknown): string[] {
  const events = Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : typeof value === 'string'
      ? [value]
      : []
  if (events.length === 0) throw invalidField('events')
  const unknown = events.filter((event) => !WEBHOOK_EVENTS.includes(event as any))
  if (unknown.length) {
    throw invalidField('events', `Unknown event type: ${unknown.join(', ')}`)
  }
  return Array.from(new Set(events))
}

export async function POST(request: NextRequest) {
  return withApi(request, {}, async ({ payload, request: req }) => {
    const body = await readJson<{ endpoint?: string; events?: unknown; description?: string }>(req)
    const endpoint = validateEndpoint(requireString(body.endpoint, 'endpoint'))
    const events = validateEvents(body.events)

    const { doc } = await createWebhookRecord(payload, {
      endpoint,
      events,
      description: body.description ?? '',
    })

    return {
      status: 201,
      body: serializeWebhook(doc as Record<string, any>, { includeSecret: true }),
    }
  })
}

export async function GET(request: NextRequest) {
  return withApi(request, {}, async ({ payload, url }) => {
    const { docs, hasMore } = await paginate(payload, {
      collection: 'webhooks',
      url,
      label: 'Webhook',
    })
    return { status: 200, body: listResponse(docs.map((doc) => serializeWebhook(doc)), hasMore) }
  })
}
