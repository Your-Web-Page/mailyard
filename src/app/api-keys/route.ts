import type { NextRequest } from 'next/server'

import { invalidField, ApiError } from '@/lib/api/errors'
import { listResponse, paginate } from '@/lib/api/list'
import { optionsResponse, withApi } from '@/lib/api/response'
import { readJson, requireString } from '@/lib/api/validate'
import { createApiKeyRecord } from '@/lib/api-keys'
import { serializeApiKey } from '@/lib/resend'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export function OPTIONS() {
  return optionsResponse()
}

/** POST /api-keys — the token is returned exactly once. */
export async function POST(request: NextRequest) {
  return withApi(request, {}, async ({ payload, request: req }) => {
    const body = await readJson<{
      name?: string
      permission?: 'full_access' | 'sending_access'
      domain_id?: string
    }>(req)

    const name = requireString(body.name, 'name')
    const permission = body.permission ?? 'full_access'
    if (permission !== 'full_access' && permission !== 'sending_access') {
      throw invalidField('permission')
    }

    let domainId: string | null = null
    if (body.domain_id) {
      const domain = await payload.find({
        collection: 'domains',
        where: { resendId: { equals: body.domain_id } },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      if (!domain.docs[0]) throw new ApiError(404, 'not_found', 'Domain not found')
      domainId = String((domain.docs[0] as Record<string, any>).id)
    }

    const { doc, token } = await createApiKeyRecord(payload, {
      name,
      permission,
      domain: domainId,
    })

    return {
      status: 201,
      body: { id: doc.resendId, token },
    }
  })
}

export async function GET(request: NextRequest) {
  return withApi(request, {}, async ({ payload, url }) => {
    const { docs, hasMore } = await paginate(payload, {
      collection: 'api-keys',
      url,
      label: 'API key',
      depth: 1,
    })
    return { status: 200, body: listResponse(docs.map((doc) => serializeApiKey(doc)), hasMore) }
  })
}
