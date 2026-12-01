import type { NextRequest } from 'next/server'

import { ApiError, invalidField } from '@/lib/api/errors'
import { findApiKey } from '@/lib/api/queries'
import { optionsResponse, withApi } from '@/lib/api/response'
import { readJson } from '@/lib/api/validate'
import { serializeApiKey } from '@/lib/resend'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string }> }

export function OPTIONS() {
  return optionsResponse()
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload, request: req }) => {
    const doc = await findApiKey(payload, id)
    const body = await readJson<{
      name?: string
      permission?: 'full_access' | 'sending_access'
      domain_id?: string | null
    }>(req)

    const data: Record<string, unknown> = {}
    if (typeof body.name === 'string' && body.name.trim()) data.name = body.name.trim()
    if (body.permission) {
      if (body.permission !== 'full_access' && body.permission !== 'sending_access') {
        throw invalidField('permission')
      }
      data.permission = body.permission
    }
    if (body.domain_id === null) {
      data.domain = null
    } else if (body.domain_id) {
      const domain = await payload.find({
        collection: 'domains',
        where: { resendId: { equals: body.domain_id } },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      if (!domain.docs[0]) throw new ApiError(404, 'not_found', 'Domain not found')
      data.domain = String((domain.docs[0] as Record<string, any>).id)
    }

    const updated = await payload.update({
      collection: 'api-keys',
      id: doc.id,
      data: data as Record<string, never>,
      depth: 1,
      overrideAccess: true,
    })

    return { status: 200, body: serializeApiKey(updated as Record<string, any>) }
  })
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload }) => {
    const doc = await findApiKey(payload, id)
    await payload.delete({ collection: 'api-keys', id: doc.id, overrideAccess: true })
    return { status: 200, body: { object: 'api_key', id: doc.resendId, deleted: true } }
  })
}
