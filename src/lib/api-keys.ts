import type { Payload } from 'payload'

import { hashToken, newApiToken, newId, previewToken } from './crypto'

export type ApiKeyPermission = 'full_access' | 'sending_access'

export type CreateApiKeyInput = {
  name: string
  permission: ApiKeyPermission
  domain?: string | null
}

/**
 * The single owner of API-key creation. The raw token is returned exactly once;
 * both POST /api-keys and /admin/api-keys/new call this.
 */
export async function createApiKeyRecord(payload: Payload, input: CreateApiKeyInput) {
  const token = newApiToken()
  const doc = await payload.create({
    collection: 'api-keys',
    data: {
      resendId: newId(),
      name: input.name,
      tokenHash: hashToken(token),
      preview: previewToken(token),
      permission: input.permission,
      domain: input.domain ?? null,
    },
    overrideAccess: true,
  })

  return { doc: doc as Record<string, any>, token }
}
