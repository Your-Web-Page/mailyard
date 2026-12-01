import type { NextRequest } from 'next/server'

import { ApiError, invalidField } from '@/lib/api/errors'
import { findEmail } from '@/lib/api/queries'
import { optionsResponse, withApi } from '@/lib/api/response'
import { readJson } from '@/lib/api/validate'
import { serializeEmail } from '@/lib/resend'
import { parseScheduledAt } from '@/lib/utils'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string }> }

export function OPTIONS() {
  return optionsResponse()
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload }) => {
    const doc = await findEmail(payload, id)
    return { status: 200, body: serializeEmail(doc) }
  })
}

/** PATCH /emails/:id — reschedules a scheduled email. */
export async function PATCH(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, { access: 'send' }, async ({ payload, request: req }) => {
    const doc = await findEmail(payload, id)
    if (doc.status !== 'scheduled') {
      throw new ApiError(400, 'validation_error', 'Only scheduled emails can be updated.')
    }

    const body = await readJson<{ scheduled_at?: string }>(req)
    const scheduledFor = parseScheduledAt(body.scheduled_at)
    if (!scheduledFor) throw invalidField('scheduled_at')

    const updated = await payload.update({
      collection: 'emails',
      id: doc.id,
      data: { scheduledAt: scheduledFor.toISOString() },
      depth: 1,
      overrideAccess: true,
    })

    return { status: 200, body: serializeEmail(updated as Record<string, any>) }
  })
}
