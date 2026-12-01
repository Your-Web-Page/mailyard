import { NextResponse, type NextRequest } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'

import { findEmail } from '@/lib/api/queries'
import { attachmentIndex, verifyAttachmentSignature } from '@/lib/attachments'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string; attachmentId: string }> }

function errorResponse(status: number, message: string) {
  return NextResponse.json(
    {
      statusCode: status,
      name: status === 403 ? 'validation_error' : 'not_found',
      message,
    },
    { status },
  )
}

/**
 * GET /emails/:id/attachments/:attachment_id/download — the signed, expiring
 * URL returned in `download_url`. No API key is needed: the signature is the
 * authorisation, so the link works in a browser.
 */
export async function GET(request: NextRequest, context: RouteContext) {
  const { id, attachmentId } = await context.params
  const expires = Number(request.nextUrl.searchParams.get('expires'))
  const signature = request.nextUrl.searchParams.get('signature') ?? ''

  if (!verifyAttachmentSignature(id, attachmentId, expires, signature)) {
    return errorResponse(403, 'Invalid or expired download link')
  }

  const index = attachmentIndex(id, attachmentId)
  if (index === null) return errorResponse(404, 'Attachment not found')

  const payload = await getPayload({ config })
  const email = await findEmail(payload, id)
  const attachment = email.attachments?.[index]
  if (!attachment?.content) return errorResponse(404, 'Attachment not found')

  const bytes = new Uint8Array(Buffer.from(attachment.content, 'base64'))
  const filename = String(attachment.filename ?? 'attachment').replace(/["\r\n]/g, '')

  return new NextResponse(bytes, {
    status: 200,
    headers: {
      'content-type': attachment.content_type || 'application/octet-stream',
      'content-length': String(bytes.byteLength),
      'content-disposition': `attachment; filename="${filename}"`,
      'cache-control': 'private, max-age=0, no-store',
    },
  })
}