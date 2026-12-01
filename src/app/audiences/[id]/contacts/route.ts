import type { NextRequest } from 'next/server'

import { listResponse, paginate } from '@/lib/api/list'
import { optionsResponse, withApi } from '@/lib/api/response'
import { readJson } from '@/lib/api/validate'
import type { ContactInput } from '@/lib/contacts'
import { createContactRecord, requireAudience } from '@/lib/contacts'
import { serializeContact } from '@/lib/resend'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string }> }

export function OPTIONS() {
  return optionsResponse()
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload, url }) => {
    const audience = await requireAudience(payload, id)
    const { docs, hasMore } = await paginate(payload, {
      collection: 'contacts',
      url,
      label: 'Contact',
      where: [{ audience: { equals: audience.id } }],
      depth: 1,
    })
    return { status: 200, body: listResponse(docs.map((doc) => serializeContact(doc)), hasMore) }
  })
}

export async function POST(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload, request: req }) => {
    const audience = await requireAudience(payload, id)
    const body = await readJson<ContactInput>(req)
    const { doc } = await createContactRecord(payload, audience, body)
    return { status: 201, body: { object: 'contact', id: doc.resendId } }
  })
}
