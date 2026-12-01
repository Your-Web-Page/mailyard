'use server'

import { revalidatePath } from 'next/cache'

import { getSession } from '@/lib/auth'
import { runBroadcast } from '@/lib/broadcast'

export type BroadcastActionResult = {
  ok: boolean
  message: string
  recipients?: number
  sent?: number
  failed?: number
  completed?: boolean
}

/** Used by the Operations global; sending a broadcast is irreversible. */
export async function sendBroadcastAction(id: string): Promise<BroadcastActionResult> {
  const { payload, user } = await getSession()
  if (!user) return { ok: false, message: 'Your session expired. Sign in again.' }
  if (user.role !== 'admin') {
    return { ok: false, message: 'Only workspace admins can send broadcasts.' }
  }

  let doc: Record<string, any> | null = null
  try {
    doc = (await payload.findByID({
      collection: 'broadcasts',
      id,
      depth: 0,
      overrideAccess: true,
    })) as Record<string, any> | null
  } catch {
    return { ok: false, message: 'That broadcast no longer exists.' }
  }

  if (!doc) return { ok: false, message: 'That broadcast no longer exists.' }
  if (doc.status === 'sent' || doc.status === 'sending') {
    return { ok: false, message: 'This broadcast has already been sent.' }
  }
  if (!doc.audience) return { ok: false, message: 'Choose an audience before sending.' }
  if (!doc.from || !doc.subject) {
    return { ok: false, message: 'Add a From address and a subject before sending.' }
  }
  if (!doc.html && !doc.text) {
    return { ok: false, message: 'Add an HTML or text body before sending.' }
  }

  const audienceId =
    typeof doc.audience === 'object' ? String(doc.audience.id) : String(doc.audience)

  try {
    const contacts = await payload.count({
      collection: 'contacts',
      where: {
        and: [{ audience: { equals: audienceId } }, { unsubscribed: { not_equals: true } }],
      },
      overrideAccess: true,
    })
    if (contacts.totalDocs === 0) {
      return {
        ok: false,
        message: 'That audience has no subscribed contacts, so nothing was sent.',
      }
    }

    const updated = await runBroadcast(payload, doc.id)
    revalidatePath(`/admin/collections/broadcasts/${id}`)
    revalidatePath('/admin/collections/broadcasts')
    revalidatePath('/admin/globals/operations')
    revalidatePath('/admin')

    const stats = (updated as Record<string, any> | undefined)?.stats
    const recipients = Number(stats?.recipients ?? 0)
    const sent = Number(stats?.sent ?? 0)
    const failed = Number(stats?.failed ?? 0)

    if (sent === 0) {
      return {
        ok: false,
        message:
          failed > 0
            ? `No emails were delivered. ${failed} ${failed === 1 ? 'delivery' : 'deliveries'} failed.`
            : 'The broadcast finished without delivering any emails.',
        recipients,
        sent,
        failed,
        completed: true,
      }
    }

    return {
      ok: failed === 0,
      message:
        `Broadcast sent to ${sent} contact${sent === 1 ? '' : 's'}.` +
        (failed ? ` ${failed} ${failed === 1 ? 'delivery' : 'deliveries'} failed.` : ''),
      recipients,
      sent,
      failed,
      completed: true,
    }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'The broadcast could not be sent.',
    }
  }
}
