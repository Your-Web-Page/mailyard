import type { NextRequest } from 'next/server'

import { ApiError, invalidField } from '@/lib/api/errors'
import { findBroadcast } from '@/lib/api/queries'
import { optionsResponse, withApi } from '@/lib/api/response'
import { readJson } from '@/lib/api/validate'
import { runBroadcast } from '@/lib/broadcast'
import { parseScheduledAt } from '@/lib/utils'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string }> }

export function OPTIONS() {
  return optionsResponse()
}

/** POST /broadcasts/:id/send — sends now or schedules for later. */
export async function POST(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload, request: req }) => {
    const doc = await findBroadcast(payload, id)
    if (doc.status === 'sent' || doc.status === 'sending') {
      throw new ApiError(400, 'validation_error', 'This broadcast has already been sent.')
    }
    if (!doc.audience) throw new ApiError(422, 'validation_error', 'Broadcast has no audience.')
    if (!doc.from || !doc.subject) {
      throw new ApiError(422, 'validation_error', 'Broadcast needs a `from` address and `subject`.')
    }

    let body: { scheduled_at?: string } = {}
    try {
      body = await readJson<{ scheduled_at?: string }>(req)
    } catch {
      body = {}
    }

    if (body.scheduled_at) {
      const parsed = parseScheduledAt(body.scheduled_at)
      if (!parsed) throw invalidField('scheduled_at')
      if (parsed.getTime() > Date.now()) {
        // Conditional on the row still being draft/queued: an immediate send
        // that claimed `sending` first must not be overwritten back to queued.
        // The adapter's updateOne is a single filtered findOneAndUpdate.
        const scheduled = await payload.db.updateOne({
          collection: 'broadcasts',
          where: {
            and: [
              { id: { equals: doc.id } },
              { status: { in: ['draft', 'queued'] } },
            ],
          },
          data: {
            status: 'queued',
            scheduledAt: parsed.toISOString(),
            updatedAt: new Date().toISOString(),
          },
        })
        if (!scheduled) {
          throw new ApiError(
            400,
            'validation_error',
            'This broadcast is already being sent or has been sent.',
          )
        }
        return { status: 200, body: { id: doc.resendId } }
      }
    }

    try {
      await runBroadcast(payload, doc.id)
    } catch (error) {
      throw new ApiError(
        409,
        'validation_error',
        error instanceof Error ? error.message : 'The broadcast could not be sent.',
      )
    }
    return { status: 200, body: { id: doc.resendId } }
  })
}
