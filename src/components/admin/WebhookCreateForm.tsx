'use client'

import { PayloadLink as Link } from '@payloadcms/ui'
import { useActionState, useState } from 'react'

import {
  DEFAULT_WEBHOOK_EVENTS,
  SELECTABLE_WEBHOOK_EVENTS,
} from '@/lib/events'

import styles from './admin.module.css'
import { createWebhookAction, type WebhookCreateState } from './webhook-actions'

const INITIAL: WebhookCreateState = { ok: false }

export function WebhookCreateForm() {
  const [state, action, pending] = useActionState(createWebhookAction, INITIAL)
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)

  async function copySecret() {
    if (!state.secret) return
    try {
      await navigator.clipboard.writeText(state.secret)
      setCopied(true)
      setCopyFailed(false)
    } catch {
      setCopied(false)
      setCopyFailed(true)
    }
  }

  if (state.ok && state.secret) {
    return (
      <div className={styles.form}>
        <div className={styles.successBox} role="status">
          <strong>Webhook created.</strong> Store this signing secret now — it is not readable
          later. Deliveries are signed with Svix-compatible headers.
        </div>
        <code className={styles.tokenBox}>{state.secret}</code>
        <div className={styles.formActions}>
          <button type="button" className={styles.button} onClick={copySecret}>
            {copied ? 'Copied' : 'Copy secret'}
          </button>
          <Link className={styles.secondaryButton} href="/admin/collections/webhooks">
            View webhooks
          </Link>
          <a className={styles.secondaryButton} href="/admin/webhooks/new">
            Create another
          </a>
        </div>
        {copyFailed ? (
          <p className={styles.errorBox} role="alert">
            Copy failed — select the secret above and copy it manually.
          </p>
        ) : null}
      </div>
    )
  }

  return (
    <form action={action} className={styles.form}>
      <div className={styles.field}>
        <label className={styles.label} htmlFor="webhook-endpoint">
          Endpoint
        </label>
        <input
          className={styles.input}
          id="webhook-endpoint"
          name="endpoint"
          placeholder="https://example.com/webhooks/email"
          autoComplete="off"
          required
        />
        <p className={styles.hint}>
          Must be HTTPS. Loopback HTTP is allowed only when the deployment opts in.
        </p>
      </div>

      <div className={styles.field}>
        <label className={styles.label} htmlFor="webhook-description">
          Description (optional)
        </label>
        <input
          className={styles.input}
          id="webhook-description"
          name="description"
          placeholder="Billing events"
          autoComplete="off"
        />
      </div>

      <fieldset className={styles.fieldset}>
        <legend className={styles.label}>Events</legend>
        <div className={styles.checkGrid}>
          {SELECTABLE_WEBHOOK_EVENTS.map((event) => (
            <label className={styles.checkRow} key={event}>
              <input
                type="checkbox"
                name="events"
                value={event}
                defaultChecked={DEFAULT_WEBHOOK_EVENTS.includes(event)}
              />
              <span className={styles.mono}>{event}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {state.error ? (
        <p className={styles.errorBox} role="alert">
          {state.error}
        </p>
      ) : null}

      <div className={styles.formActions}>
        <button className={styles.button} type="submit" disabled={pending}>
          {pending ? 'Creating…' : 'Create webhook'}
        </button>
        <span className={styles.hint}>The signing secret is shown once.</span>
      </div>
    </form>
  )
}
