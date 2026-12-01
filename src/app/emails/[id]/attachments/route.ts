import type { NextRequest } from 'next/server'

import { findEmail } from '@/lib/api/queries'
import { optionsResponse, withApi } from '@/lib/api/response'
import { serializeAttachment } from '@/lib/resend'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string }> }

export function OPTIONS() {
  return optionsResponse()
}

/** GET /emails/:id/attachments — attachment metadata for a sent email. */
export async function GET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload }) => {
    const doc = await findEmail(payload, id)
    const data = (doc.attachments ?? []).map((attachment: Record<string, any>, index: number) =>
      serializeAttachment(doc.resendId, attachment, index),
    )

    return { status: 200, body: { object: 'list', has_more: false, data } }
  })
}
