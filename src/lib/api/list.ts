import type { Payload, Where } from 'payload'

import { notFound } from './errors'
import { parseLimit } from './validate'

/**
 * Shared Resend-style cursor pagination.
 *
 * Lists are sorted newest-first; `after` walks to older rows and `before` to
 * newer ones, both keyed by the Resend UUID of the row.
 */
export async function paginate(
  payload: Payload,
  options: {
    collection: string
    url: URL
    label: string
    where?: Where[]
    sort?: string
    depth?: number
    defaultLimit?: number
    maxLimit?: number
  },
): Promise<{ docs: Record<string, any>[]; hasMore: boolean }> {
  const limit = parseLimit(options.url, options.defaultLimit ?? 20, options.maxLimit ?? 100)
  const after = options.url.searchParams.get('after')
  const before = options.url.searchParams.get('before')
  const conditions: Where[] = [...(options.where ?? [])]

  if (after || before) {
    const reference = await payload.find({
      collection: options.collection as never,
      where: { resendId: { equals: (after ?? before)! } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })

    const doc = reference.docs[0] as Record<string, any> | undefined
    if (!doc) throw notFound(options.label)
    const createdAt = new Date(doc.createdAt).toISOString()
    conditions.push({ createdAt: after ? { less_than: createdAt } : { greater_than: createdAt } })
  }

  const found = await payload.find({
    collection: options.collection as never,
    where: conditions.length ? { and: conditions } : {},
    sort: options.sort ?? '-createdAt',
    limit,
    depth: options.depth ?? 0,
    overrideAccess: true,
  })

  return {
    docs: found.docs as unknown as Record<string, any>[],
    hasMore: Boolean(found.hasNextPage),
  }
}

export function listResponse(
  data: unknown[],
  hasMore: boolean,
): { object: 'list'; has_more: boolean; data: unknown[] } {
  return { object: 'list', has_more: hasMore, data }
}
