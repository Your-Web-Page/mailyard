'use server'

import { revalidatePath } from 'next/cache'

import { getSession } from '@/lib/auth'
import { verifyDomainRecord } from '@/lib/domains'

export type DomainActionResult = { ok: boolean; message: string }

/** Used by the "Verify relay" button in the Operations global. */
export async function verifyDomainAction(id: string): Promise<DomainActionResult> {
  const { payload, user } = await getSession()
  if (!user) return { ok: false, message: 'Your session expired. Sign in again.' }
  if (user.role !== 'admin') {
    return { ok: false, message: 'Only workspace admins can verify domains.' }
  }

  let doc: Record<string, any> | null = null
  try {
    doc = (await payload.findByID({
      collection: 'domains',
      id,
      depth: 0,
      overrideAccess: true,
    })) as Record<string, any> | null
  } catch {
    return { ok: false, message: 'That domain no longer exists.' }
  }

  if (!doc) return { ok: false, message: 'That domain no longer exists.' }

  try {
    const updated = await verifyDomainRecord(payload, doc)
    revalidatePath(`/admin/collections/domains/${id}`)
    revalidatePath('/admin/collections/domains')
    revalidatePath('/admin/globals/operations')
    revalidatePath('/admin')

    if (updated.status === 'verified') {
      return { ok: true, message: 'Relay verified. This domain can send mail.' }
    }

    return {
      ok: false,
      message: updated.error || `The relay check did not pass (status: ${updated.status}).`,
    }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'The relay check could not run.',
    }
  }
}
