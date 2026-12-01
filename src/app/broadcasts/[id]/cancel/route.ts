import type { NextRequest } from 'next/server'

import { ApiError } from '@/lib/api/errors'
import { findBroadcast } from '@/lib/api/queries'
import { optionsResponse, withApi } from '@/lib/api/response'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string }> }

export function OPTIONS() {
  return optionsResponse()
}

export async function POST(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload }) => {
    const doc = await findBroadcast(payload, id)
    if (doc.status !== 'queued' && doc.status !== 'draft') {
      throw new ApiError(400, 'validation_error', 'Only scheduled broadcasts can be canceled.')
    }

    await payload.update({
      collection: 'broadcasts',
      id: doc.id,
      data: { status: 'canceled', scheduledAt: null },
      overrideAccess: true,
    })

    return { status: 200, body: { id: doc.resendId, object: 'broadcast', status: 'canceled' } }
  })
}
