import { getPayload, type Payload } from 'payload'
import config from '@payload-config'

import { hashToken } from '@/lib/crypto'
import { ApiError, invalidApiKey, missingApiKey } from './errors'
import { domainOf, parseAddress } from '@/lib/utils'

export type ApiKeyDoc = Record<string, any>

export async function authenticate(
  request: Request,
): Promise<{ payload: Payload; apiKey: ApiKeyDoc }> {
  const header = request.headers.get('authorization')
  if (!header) throw missingApiKey()

  const match = /^Bearer\s+(.+)$/i.exec(header.trim())
  if (!match) throw invalidApiKey()

  const token = match[1].trim()
  if (!token) throw invalidApiKey()

  const payload = await getPayload({ config })
  const found = await payload.find({
    collection: 'api-keys',
    where: { tokenHash: { equals: hashToken(token) } },
    limit: 1,
    depth: 1,
    overrideAccess: true,
  })

  const apiKey = found.docs[0] as ApiKeyDoc | undefined
  if (!apiKey) throw invalidApiKey()

  const lastUsed = apiKey.lastUsedAt ? new Date(apiKey.lastUsedAt).getTime() : 0
  if (Date.now() - lastUsed > 60_000) {
    void payload
      .update({
        collection: 'api-keys',
        id: apiKey.id,
        data: { lastUsedAt: new Date().toISOString() },
        overrideAccess: true,
      })
      .catch(() => undefined)
  }

  return { payload, apiKey }
}

/** Enforces `sending_access` keys restricted to a single domain. */
export function assertKeyCanSendFrom(apiKey: ApiKeyDoc, from: string) {
  const restrictedDomain =
    apiKey?.domain && typeof apiKey.domain === 'object' ? apiKey.domain.name : null
  if (!restrictedDomain) return

  const senderDomain = domainOf(parseAddress(String(from ?? '')).email)
  if (senderDomain !== String(restrictedDomain).toLowerCase()) {
    throw new ApiError(
      403,
      'validation_error',
      `This API key can only send from the ${restrictedDomain} domain.`,
    )
  }
}
