import type { NextRequest } from 'next/server'
import type { Where } from 'payload'

import { assertKeyCanSendFrom } from '@/lib/api/auth'
import { ApiError, notFound } from '@/lib/api/errors'
import { optionsResponse, withApi } from '@/lib/api/response'
import { parseLimit, readJson } from '@/lib/api/validate'
import type { SendEmailInput } from '@/lib/compose'
import { sendEmail } from '@/lib/compose'
import { serializeEmail } from '@/lib/resend'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export function OPTIONS() {
  return optionsResponse()
}

/** POST /emails — Resend's send endpoint. */
export async function POST(request: NextRequest) {
  return withApi(request, { access: 'send' }, async ({ payload, apiKey, request: req }) => {
    const body = await readJson<SendEmailInput & { attachments?: unknown }>(req)
    if (Array.isArray(body) || typeof body !== 'object' || body === null) {
      throw new ApiError(400, 'validation_error', 'Request body must be a JSON object.')
    }

    if (typeof body.from === 'string') assertKeyCanSendFrom(apiKey, body.from)

    const idempotencyKey = req.headers.get('idempotency-key') ?? undefined
    const { doc, deduped } = await sendEmail(payload, {
      ...body,
      idempotencyKey,
      apiKeyName: apiKey.name,
    })

    return {
      status: 200,
      body: { id: doc.resendId },
      headers: deduped ? { 'idempotent-replayed': 'true' } : undefined,
    }
  })
}

/** GET /emails — cursor paginated list. */
export async function GET(request: NextRequest) {
  return withApi(request, {}, async ({ payload, url }) => {
    const limit = parseLimit(url)
    const after = url.searchParams.get('after')
    const before = url.searchParams.get('before')
    const conditions: Where[] = []

    if (after) {
      const reference = await referenceEmail(payload, after)
      conditions.push({ createdAt: { less_than: reference.createdAt } })
    }
    if (before) {
      const reference = await referenceEmail(payload, before)
      conditions.push({ createdAt: { greater_than: reference.createdAt } })
    }

    const found = await payload.find({
      collection: 'emails',
      where: conditions.length ? { and: conditions } : {},
      sort: '-createdAt',
      limit,
      depth: 1,
      overrideAccess: true,
    })

    return {
      status: 200,
      body: {
        object: 'list',
        has_more: Boolean(found.hasNextPage),
        data: found.docs.map(serializeEmail),
      },
    }
  })
}

async function referenceEmail(payload: Parameters<typeof sendEmail>[0], id: string) {
  const found = await payload.find({
    collection: 'emails',
    where: { resendId: { equals: id } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const doc = found.docs[0] as Record<string, any> | undefined
  if (!doc) throw notFound('Email')
  return { createdAt: new Date(doc.createdAt).toISOString() }
}
