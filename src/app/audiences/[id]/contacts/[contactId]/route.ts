import type { NextRequest } from 'next/server'

import { findContact } from '@/lib/api/queries'
import { optionsResponse, withApi } from '@/lib/api/response'
import { readJson } from '@/lib/api/validate'
import type { ContactInput } from '@/lib/contacts'
import { requireAudience } from '@/lib/contacts'
import { serializeContact } from '@/lib/resend'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string; contactId: string }> }

export function OPTIONS() {
  return optionsResponse()
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { id, contactId } = await context.params
  return withApi(request, {}, async ({ payload }) => {
    await requireAudience(payload, id)
    const doc = await findContact(payload, contactId)
    return { status: 200, body: serializeContact(doc) }
  })
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const { id, contactId } = await context.params
  return withApi(request, {}, async ({ payload, request: req }) => {
    await requireAudience(payload, id)
    const doc = await findContact(payload, contactId)
    const body = await readJson<ContactInput>(req)

    const updated = await payload.update({
      collection: 'contacts',
      id: doc.id,
      data: {
        ...(body.first_name !== undefined ? { first_name: body.first_name } : {}),
        ...(body.last_name !== undefined ? { last_name: body.last_name } : {}),
        ...(body.unsubscribed !== undefined ? { unsubscribed: Boolean(body.unsubscribed) } : {}),
        ...(body.properties !== undefined ? { properties: body.properties } : {}),
      },
      depth: 1,
      overrideAccess: true,
    })

    return { status: 200, body: serializeContact(updated as Record<string, any>) }
  })
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const { id, contactId } = await context.params
  return withApi(request, {}, async ({ payload }) => {
    await requireAudience(payload, id)
    const doc = await findContact(payload, contactId)
    await payload.delete({ collection: 'contacts', id: doc.id, overrideAccess: true })
    return { status: 200, body: { object: 'contact', id: doc.resendId, deleted: true } }
  })
}
