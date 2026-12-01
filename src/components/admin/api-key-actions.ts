'use server'

import { revalidatePath } from 'next/cache'

import { createApiKeyRecord } from '@/lib/api-keys'
import { getSession } from '@/lib/auth'

export type ApiKeyCreateState = {
  ok: boolean
  error?: string
  token?: string
  preview?: string
  id?: string
}

/**
 * Used by /admin/api-keys/new. The raw token exists only in this response; the
 * database stores its hash and a short preview, exactly like POST /api-keys.
 */
export async function createApiKeyAction(
  _previous: ApiKeyCreateState,
  formData: FormData,
): Promise<ApiKeyCreateState> {
  const { payload, user } = await getSession()
  if (!user) return { ok: false, error: 'Your session expired. Sign in again at /admin/login.' }
  if (user.role !== 'admin') {
    return { ok: false, error: 'Only workspace admins can create API keys.' }
  }

  const name = String(formData.get('name') ?? '').trim()
  if (!name) return { ok: false, error: 'Give the key a name so it can be recognised later.' }

  const permission = String(formData.get('permission') ?? 'full_access')
  if (permission !== 'full_access' && permission !== 'sending_access') {
    return { ok: false, error: 'Choose a valid permission.' }
  }

  const domainValue = String(formData.get('domain') ?? '').trim()
  let domain: string | number | null = null
  if (domainValue) {
    try {
      const found = await payload.findByID({
        collection: 'domains',
        id: domainValue,
        depth: 0,
        overrideAccess: true,
      })
      domain = found?.id ?? null
    } catch {
      return { ok: false, error: 'That domain no longer exists.' }
    }
  }

  try {
    const { doc, token } = await createApiKeyRecord(payload, {
      name,
      permission,
      domain,
    })

    revalidatePath('/admin/collections/api-keys')
    revalidatePath('/admin')

    return {
      ok: true,
      token,
      preview: doc.preview,
      id: String(doc.id),
    }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'The key could not be created.',
    }
  }
}
