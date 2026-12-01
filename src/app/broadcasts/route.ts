import type { NextRequest } from 'next/server'

import { ApiError, invalidField, notFound } from '@/lib/api/errors'
import { listResponse, paginate } from '@/lib/api/list'
import { optionsResponse, withApi } from '@/lib/api/response'
import { readJson, requireString } from '@/lib/api/validate'
import { newId } from '@/lib/crypto'
import { serializeBroadcast } from '@/lib/resend'
import { parseScheduledAt } from '@/lib/utils'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type BroadcastBody = {
  name?: string
  audience_id?: string
  from?: string
  subject?: string
  html?: string
  text?: string
  reply_to?: string | string[]
  preview_text?: string
  scheduled_at?: string
}

export function OPTIONS() {
  return optionsResponse()
}

export async function POST(request: NextRequest) {
  return withApi(request, {}, async ({ payload, request: req }) => {
    const body = await readJson<BroadcastBody>(req)
    const name = requireString(body.name, 'name')
    const audienceId = requireString(body.audience_id, 'audience_id')

    const audience = await payload.find({
      collection: 'audiences',
      where: { resendId: { equals: audienceId } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    if (!audience.docs[0]) throw notFound('Audience')

    let scheduledAt: string | null = null
    if (body.scheduled_at) {
      const parsed = parseScheduledAt(body.scheduled_at)
      if (!parsed) throw invalidField('scheduled_at')
      scheduledAt = parsed.toISOString()
    }

    if (!body.html && !body.text) {
      throw new ApiError(422, 'validation_error', 'Invalid `html` field. Provide html or text.')
    }

    const doc = await payload.create({
      collection: 'broadcasts',
      data: {
        resendId: newId(),
        name,
        audience: (audience.docs[0] as Record<string, any>).id,
        from: body.from ?? '',
        subject: body.subject ?? '',
        preview_text: body.preview_text ?? '',
        reply_to: Array.isArray(body.reply_to)
          ? body.reply_to
          : body.reply_to
            ? [body.reply_to]
            : [],
        html: body.html ?? '',
        text: body.text ?? '',
        status: 'draft',
        scheduledAt,
      },
      depth: 1,
      overrideAccess: true,
    })

    return { status: 201, body: serializeBroadcast(doc as Record<string, any>) }
  })
}

export async function GET(request: NextRequest) {
  return withApi(request, {}, async ({ payload, url }) => {
    const { docs, hasMore } = await paginate(payload, {
      collection: 'broadcasts',
      url,
      label: 'Broadcast',
      depth: 1,
    })
    return { status: 200, body: listResponse(docs.map((doc) => serializeBroadcast(doc)), hasMore) }
  })
}
