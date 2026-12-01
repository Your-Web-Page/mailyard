import type { NextRequest } from 'next/server'

import { findAudience } from '@/lib/api/queries'
import { optionsResponse, withApi } from '@/lib/api/response'
import { serializeAudience } from '@/lib/resend'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string }> }

export function OPTIONS() {
  return optionsResponse()
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload }) => {
    const doc = await findAudience(payload, id)
    return { status: 200, body: serializeAudience(doc) }
  })
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload }) => {
    const doc = await findAudience(payload, id)

    const contacts = await payload.find({
      collection: 'contacts',
      where: { audience: { equals: doc.id } },
      limit: 1000,
      depth: 0,
      overrideAccess: true,
    })
    for (const contact of contacts.docs) {
      await payload.delete({ collection: 'contacts', id: contact.id, overrideAccess: true })
    }

    await payload.delete({ collection: 'audiences', id: doc.id, overrideAccess: true })
    return { status: 200, body: { object: 'audience', id: doc.resendId, deleted: true } }
  })
}
