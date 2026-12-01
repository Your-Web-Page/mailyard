import type { NextRequest } from 'next/server'
import type { Where } from 'payload'

import { ApiError } from '@/lib/api/errors'
import { listResponse, paginate } from '@/lib/api/list'
import { optionsResponse, withApi } from '@/lib/api/response'
import { readJson } from '@/lib/api/validate'
import type { ContactInput } from '@/lib/contacts'
import { createContactRecord, requireAudience } from '@/lib/contacts'
import { serializeContact } from '@/lib/resend'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export function OPTIONS() {
  return optionsResponse()
}

export async function POST(request: NextRequest) {
  return withApi(request, {}, async ({ payload, request: req }) => {
    const body = await readJson<ContactInput>(req)

    let audienceId = body.audience_id
    if (!audienceId) {
      const audiences = await payload.find({
        collection: 'audiences',
        limit: 2,
        depth: 0,
        overrideAccess: true,
      })
      const only = audiences.docs[0] as Record<string, any> | undefined
      if (audiences.docs.length !== 1 || !only) {
        throw new ApiError(422, 'missing_required_field', 'Missing `audience_id` field')
      }
      audienceId = String(only.resendId)
    }

    const audience = await requireAudience(payload, audienceId)
    const { doc } = await createContactRecord(payload, audience, body)
    return { status: 201, body: { object: 'contact', id: doc.resendId } }
  })
}

export async function GET(request: NextRequest) {
  return withApi(request, {}, async ({ payload, url }) => {
    const audienceId = url.searchParams.get('audience_id')
    const conditions: Where[] = []

    if (audienceId) {
      const audience = await requireAudience(payload, audienceId)
      conditions.push({ audience: { equals: audience.id } })
    }

    const { docs, hasMore } = await paginate(payload, {
      collection: 'contacts',
      url,
      label: 'Contact',
      where: conditions,
      depth: 1,
    })
    return { status: 200, body: listResponse(docs.map((doc) => serializeContact(doc)), hasMore) }
  })
}
