import type { NextRequest } from 'next/server'

import { ApiError } from '@/lib/api/errors'
import { findEmail } from '@/lib/api/queries'
import { optionsResponse, withApi } from '@/lib/api/response'
import { serializeEmail } from '@/lib/resend'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string }> }

export function OPTIONS() {
  return optionsResponse()
}

/** POST /emails/:id/cancel — cancels a scheduled email. */
export async function POST(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, { access: 'send' }, async ({ payload }) => {
    const doc = await findEmail(payload, id)
    if (doc.status !== 'scheduled') {
      throw new ApiError(400, 'validation_error', 'Only scheduled emails can be canceled.')
    }

    const updated = await payload.update({
      collection: 'emails',
      id: doc.id,
      data: { status: 'canceled', lastEvent: 'email.canceled' },
      depth: 1,
      overrideAccess: true,
    })

    return { status: 200, body: serializeEmail(updated as Record<string, any>) }
  })
}
