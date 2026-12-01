import type { Payload } from 'payload'

/**
 * Emits `contact.*` / `domain.*` webhooks from Payload collection hooks. The
 * payload is small on purpose: subscribers get the id and the identifying
 * field, and can call the API for the rest.
 */
export async function emitCollectionEvent(
  payload: Payload,
  kind: 'contact' | 'domain',
  action: 'created' | 'updated' | 'deleted',
  doc: Record<string, any>,
): Promise<void> {
  if (!doc?.resendId) return

  const data: Record<string, unknown> = { object: kind, id: doc.resendId }
  if (kind === 'contact') data.email = doc.email
  if (kind === 'domain') data.name = doc.name

  const { emitWebhookEvent } = await import('./webhooks')
  await emitWebhookEvent(payload, `${kind}.${action}`, data)
}