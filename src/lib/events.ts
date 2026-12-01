/** Event types a webhook can subscribe to. */
export const WEBHOOK_EVENTS = [
  'email.sent',
  'email.delivered',
  'email.delivery_delayed',
  'email.bounced',
  'email.complained',
  'email.opened',
  'email.clicked',
  'email.failed',
  'email.scheduled',
  'email.received',
  'contact.created',
  'contact.updated',
  'contact.deleted',
  'domain.created',
  'domain.updated',
  'domain.deleted',
  'webhook.test',
] as const

export type WebhookEventType = (typeof WEBHOOK_EVENTS)[number]

/**
 * The events this deployment can actually produce. `email.delivered`,
 * `email.opened`, `email.clicked`, `email.complained` and `email.received` are
 * accepted for API compatibility (they may arrive from a relay or a provider),
 * but nothing here generates them, so the dashboard does not offer them.
 */
export const SELECTABLE_WEBHOOK_EVENTS: WebhookEventType[] = [
  'email.sent',
  'email.bounced',
  'email.failed',
  'email.scheduled',
  'contact.created',
  'contact.updated',
  'contact.deleted',
  'domain.created',
  'domain.updated',
  'domain.deleted',
  'webhook.test',
]

export const DEFAULT_WEBHOOK_EVENTS: WebhookEventType[] = [
  'email.sent',
  'email.bounced',
  'email.failed',
]
