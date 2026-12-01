import type { NextRequest } from 'next/server'

import { findWebhook } from '@/lib/api/queries'
import { optionsResponse, withApi } from '@/lib/api/response'
import { parseLimit } from '@/lib/api/validate'
import { serializeWebhookEvent } from '@/lib/resend'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string }> }

export function OPTIONS() {
  return optionsResponse()
}

/** GET /webhooks/:id/events — delivery log for one endpoint. */
export async function GET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload, url }) => {
    const hook = await findWebhook(payload, id)
    const limit = parseLimit(url)
    const found = await payload.find({
      collection: 'webhook-deliveries',
      where: { webhook: { equals: hook.id } },
      sort: '-createdAt',
      limit,
      depth: 0,
      overrideAccess: true,
    })

    return {
      status: 200,
      body: {
        object: 'list',
        has_more: Boolean(found.hasNextPage),
        data: found.docs.map((doc) => serializeWebhookEvent(doc as Record<string, any>)),
      },
    }
  })
}
