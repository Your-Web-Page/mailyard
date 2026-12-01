'use server'

import { revalidatePath } from 'next/cache'

import type { ActionState } from '@/lib/action-state'
import { ApiError } from '@/lib/api/errors'
import { getSession } from '@/lib/auth'
import { sendEmail } from '@/lib/compose'

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? '').trim()
}

/**
 * Used by /admin/send. The admin panel's cookie session authenticates the
 * request, and the message takes the exact same persistence + SMTP path as
 * POST /emails.
 */
export async function sendAdminEmailAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { payload, user } = await getSession()
  if (!user) {
    return { ok: false, error: 'Your session expired. Sign in again at /admin/login.' }
  }
  if (user.role !== 'admin') {
    return { ok: false, error: 'Only workspace admins can send from the admin panel.' }
  }

  const from = str(formData, 'from')
  const to = str(formData, 'to')
  const subject = str(formData, 'subject')

  if (!from) return { ok: false, error: 'Add a From address.' }
  if (!to) return { ok: false, error: 'Add at least one recipient.' }
  if (!subject) return { ok: false, error: 'Add a subject line.' }

  const scheduledAt = str(formData, 'scheduled_at')

  try {
    const { doc } = await sendEmail(payload, {
      from,
      to,
      subject,
      html: String(formData.get('html') ?? ''),
      scheduled_at: scheduledAt || null,
      apiKeyName: 'Admin',
    })

    revalidatePath('/admin')

    return {
      ok: true,
      message:
        doc.status === 'scheduled'
          ? 'Scheduled — the worker will hand it to the relay at the requested time.'
          : `Accepted by the relay as ${doc.resendId}.`,
      id: String(doc.id),
    }
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message }
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'The message could not be sent.',
    }
  }
}
