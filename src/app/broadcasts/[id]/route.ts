import type { NextRequest } from 'next/server'

import { ApiError, invalidField, notFound } from '@/lib/api/errors'
import { findBroadcast } from '@/lib/api/queries'
import { optionsResponse, withApi } from '@/lib/api/response'
import { readJson } from '@/lib/api/validate'
import { serializeBroadcast } from '@/lib/resend'
import { parseScheduledAt } from '@/lib/utils'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string }> }

export function OPTIONS() {
  return optionsResponse()
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload }) => {
    const doc = await findBroadcast(payload, id)
    return { status: 200, body: serializeBroadcast(doc) }
  })
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload, request: req }) => {
    const doc = await findBroadcast(payload, id)
    if (doc.status !== 'draft') {
      throw new ApiError(400, 'validation_error', 'Only draft broadcasts can be updated.')
    }

    const body = await readJson<Record<string, any>>(req)
    const data: Record<string, unknown> = {}
    for (const field of ['name', 'from', 'subject', 'html', 'text', 'preview_text']) {
      if (typeof body[field] === 'string') data[field] = body[field]
    }
    if (body.reply_to) {
      data.reply_to = Array.isArray(body.reply_to) ? body.reply_to : [body.reply_to]
    }
    if (body.audience_id) {
      const audience = await payload.find({
        collection: 'audiences',
        where: { resendId: { equals: body.audience_id } },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      if (!audience.docs[0]) throw notFound('Audience')
      data.audience = (audience.docs[0] as Record<string, any>).id
    }
    if (body.scheduled_at !== undefined) {
      if (body.scheduled_at === null) {
        data.scheduledAt = null
      } else {
        const parsed = parseScheduledAt(body.scheduled_at)
        if (!parsed) throw invalidField('scheduled_at')
        data.scheduledAt = parsed.toISOString()
      }
    }

    const updated = await payload.update({
      collection: 'broadcasts',
      id: doc.id,
      data: data as Record<string, never>,
      depth: 1,
      overrideAccess: true,
    })

    return { status: 200, body: serializeBroadcast(updated as Record<string, any>) }
  })
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload }) => {
    const doc = await findBroadcast(payload, id)
    if (doc.status !== 'draft') {
      throw new ApiError(400, 'validation_error', 'Only draft broadcasts can be deleted.')
    }
    await payload.delete({ collection: 'broadcasts', id: doc.id, overrideAccess: true })
    return { status: 200, body: { object: 'broadcast', id: doc.resendId, deleted: true } }
  })
}
