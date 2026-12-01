import type { NextRequest } from 'next/server'

import { assertKeyCanSendFrom } from '@/lib/api/auth'
import { ApiError } from '@/lib/api/errors'
import { optionsResponse, withApi } from '@/lib/api/response'
import { readJson } from '@/lib/api/validate'
import type { SendEmailInput } from '@/lib/compose'
import { sendEmail } from '@/lib/compose'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export function OPTIONS() {
  return optionsResponse()
}

/** POST /emails/batch — up to 100 emails in one call. */
export async function POST(request: NextRequest) {
  return withApi(request, { access: 'send' }, async ({ payload, apiKey, request: req }) => {
    const body = await readJson<SendEmailInput[]>(req)
    if (!Array.isArray(body)) {
      throw new ApiError(422, 'validation_error', 'Request body must be an array of emails.')
    }
    if (body.length === 0) {
      throw new ApiError(422, 'validation_error', 'At least one email is required.')
    }
    if (body.length > 100) {
      throw new ApiError(422, 'validation_error', 'Max 100 emails per batch request.')
    }

    for (const email of body) {
      if (!email || typeof email !== 'object') {
        throw new ApiError(422, 'validation_error', 'Each batch entry must be an object.')
      }
      if (typeof email.from === 'string') assertKeyCanSendFrom(apiKey, email.from)
    }

    const data: { id: string }[] = []
    for (const email of body) {
      const { doc } = await sendEmail(payload, { ...email, apiKeyName: apiKey.name })
      data.push({ id: doc.resendId })
    }

    return { status: 200, body: { data } }
  })
}
