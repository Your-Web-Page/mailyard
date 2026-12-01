import type { NextRequest } from 'next/server'

import { listResponse, paginate } from '@/lib/api/list'
import { optionsResponse, withApi } from '@/lib/api/response'
import { readJson, requireString } from '@/lib/api/validate'
import { newId } from '@/lib/crypto'
import { serializeAudience } from '@/lib/resend'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export function OPTIONS() {
  return optionsResponse()
}

export async function POST(request: NextRequest) {
  return withApi(request, {}, async ({ payload, request: req }) => {
    const body = await readJson<{ name?: string }>(req)
    const name = requireString(body.name, 'name')

    const doc = await payload.create({
      collection: 'audiences',
      data: { resendId: newId(), name },
      overrideAccess: true,
    })

    return { status: 201, body: serializeAudience(doc as Record<string, any>) }
  })
}

export async function GET(request: NextRequest) {
  return withApi(request, {}, async ({ payload, url }) => {
    const { docs, hasMore } = await paginate(payload, {
      collection: 'audiences',
      url,
      label: 'Audience',
    })
    return { status: 200, body: listResponse(docs.map((doc) => serializeAudience(doc)), hasMore) }
  })
}
