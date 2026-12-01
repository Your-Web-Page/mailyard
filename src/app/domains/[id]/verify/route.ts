import type { NextRequest } from 'next/server'

import { findDomain } from '@/lib/api/queries'
import { optionsResponse, withApi } from '@/lib/api/response'
import { verifyDomainRecord } from '@/lib/domains'
import { serializeDomain } from '@/lib/resend'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string }> }

export function OPTIONS() {
  return optionsResponse()
}

/**
 * POST /domains/:id/verify
 * Checks the SMTP relay this domain sends through (or the workspace relay)
 * instead of polling DNS, which is the whole point of an SMTP-native setup.
 */
export async function POST(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload }) => {
    const doc = await findDomain(payload, id)
    const verified = await verifyDomainRecord(payload, doc)
    return { status: 200, body: serializeDomain(verified) }
  })
}
