import type { NextRequest } from 'next/server'

import type { DomainInput } from '@/lib/domains'
import { createDomainRecord } from '@/lib/domains'
import { listResponse, paginate } from '@/lib/api/list'
import { optionsResponse, withApi } from '@/lib/api/response'
import { readJson } from '@/lib/api/validate'
import { serializeDomain } from '@/lib/resend'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export function OPTIONS() {
  return optionsResponse()
}

/** POST /domains — create a sending domain (optionally bound to its own SMTP relay). */
export async function POST(request: NextRequest) {
  return withApi(request, {}, async ({ payload, request: req }) => {
    const body = await readJson<DomainInput>(req)
    const doc = await createDomainRecord(payload, body)
    return { status: 201, body: serializeDomain(doc) }
  })
}

export async function GET(request: NextRequest) {
  return withApi(request, {}, async ({ payload, url }) => {
    const { docs, hasMore } = await paginate(payload, {
      collection: 'domains',
      url,
      label: 'Domain',
    })
    return { status: 200, body: listResponse(docs.map((doc) => serializeDomain(doc)), hasMore) }
  })
}
