import type { NextRequest } from 'next/server'

import { notFound } from '@/lib/api/errors'
import { findEmail } from '@/lib/api/queries'
import { optionsResponse, withApi } from '@/lib/api/response'
import { attachmentIndex } from '@/lib/attachments'
import { serializeAttachment } from '@/lib/resend'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string; attachmentId: string }> }

export function OPTIONS() {
  return optionsResponse()
}

/** GET /emails/:id/attachments/:attachment_id — metadata plus a download link. */
export async function GET(request: NextRequest, context: RouteContext) {
  const { id, attachmentId } = await context.params
  return withApi(request, {}, async ({ payload }) => {
    const doc = await findEmail(payload, id)
    const index = attachmentIndex(id, attachmentId)
    if (index === null) throw notFound('Attachment')
    const attachment = doc.attachments?.[index]
    if (!attachment) throw notFound('Attachment')

    return { status: 200, body: serializeAttachment(id, attachment, index) }
  })
}