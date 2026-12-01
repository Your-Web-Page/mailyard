'use server'

import { revalidatePath } from 'next/cache'

import { getSession } from '@/lib/auth'
import { SELECTABLE_WEBHOOK_EVENTS, type WebhookEventType } from '@/lib/events'
import { assertWebhookEndpoint, createWebhookRecord } from '@/lib/webhooks'

export type WebhookCreateState = {
  ok: boolean
  error?: string
  secret?: string
  id?: string
}

function isSelectableEvent(value: string): value is WebhookEventType {
  return (SELECTABLE_WEBHOOK_EVENTS as string[]).includes(value)
}

/** Used by /admin/webhooks/new. Native create is disabled for webhooks. */
export async function createWebhookAction(
  _previous: WebhookCreateState,
  formData: FormData,
): Promise<WebhookCreateState> {
  const { payload, user } = await getSession()
  if (!user) return { ok: false, error: 'Your session expired. Sign in again at /admin/login.' }
  if (user.role !== 'admin') {
    return { ok: false, error: 'Only workspace admins can register webhooks.' }
  }

  let endpoint = ''
  try {
    endpoint = assertWebhookEndpoint(String(formData.get('endpoint') ?? '').trim())
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Enter a valid HTTPS endpoint.',
    }
  }

  const events = Array.from(
    new Set(formData.getAll('events').map(String).filter(isSelectableEvent)),
  )
  if (events.length === 0) {
    return { ok: false, error: 'Choose at least one event to subscribe to.' }
  }

  const description = String(formData.get('description') ?? '').trim()

  try {
    const { doc, secret } = await createWebhookRecord(payload, {
      endpoint,
      events,
      description,
    })

    revalidatePath('/admin/collections/webhooks')
    revalidatePath('/admin')

    return { ok: true, secret, id: String(doc.id) }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'The webhook could not be created.',
    }
  }
}
