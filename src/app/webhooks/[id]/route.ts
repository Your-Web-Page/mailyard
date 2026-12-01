import type { NextRequest } from 'next/server'

import { findWebhook } from '@/lib/api/queries'
import { optionsResponse, withApi } from '@/lib/api/response'
import { readJson } from '@/lib/api/validate'
import { serializeWebhook } from '@/lib/resend'
import { assertWebhookEndpoint, deleteWebhookAndDeliveries } from '@/lib/webhooks'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string }> }

export function OPTIONS() {
  return optionsResponse()
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload }) => {
    const doc = await findWebhook(payload, id)
    return { status: 200, body: serializeWebhook(doc) }
  })
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload, request: req }) => {
    const doc = await findWebhook(payload, id)
    const body = await readJson<{
      endpoint?: string
      events?: unknown
      status?: 'enabled' | 'disabled'
    }>(req)

    const data: Record<string, unknown> = {}
    if (typeof body.endpoint === 'string') data.endpoint = assertWebhookEndpoint(body.endpoint)
    if (body.events !== undefined) data.events = body.events
    if (body.status === 'enabled' || body.status === 'disabled') data.status = body.status

    const updated = await payload.update({
      collection: 'webhooks',
      id: doc.id,
      data: data as Record<string, never>,
      overrideAccess: true,
    })

    return { status: 200, body: serializeWebhook(updated as Record<string, any>) }
  })
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload }) => {
    const doc = await findWebhook(payload, id)
    await deleteWebhookAndDeliveries(payload, doc)
    return { status: 200, body: { object: 'webhook', id: doc.resendId, deleted: true } }
  })
}
