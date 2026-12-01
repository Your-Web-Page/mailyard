'use client'

import { useActionState } from 'react'

import { initialActionState } from '@/lib/action-state'

import styles from './admin.module.css'
import { sendAdminEmailAction } from './send-action'

const SAMPLE_HTML = `<h1>Hello from Mailyard</h1>
<p>This message was handed to your SMTP relay — no direct MX lookup involved.</p>
<p style="color:#666">Sent from the admin panel.</p>`

export function SendForm({ defaultFrom, appUrl }: { defaultFrom: string; appUrl: string }) {
  const [state, action, pending] = useActionState(sendAdminEmailAction, initialActionState)

  return (
    <form action={action} className={styles.form}>
      <div className={styles.formRow}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="send-from">
            From
          </label>
          <input
            className={styles.input}
            id="send-from"
            name="from"
            defaultValue={defaultFrom}
            placeholder="Acme <hello@yourdomain.com>"
            autoComplete="off"
            required
          />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="send-to">
            To
          </label>
          <input
            className={styles.input}
            id="send-to"
            name="to"
            placeholder="customer@example.com"
            autoComplete="off"
            required
          />
        </div>
      </div>

      <div className={styles.formRow}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="send-subject">
            Subject
          </label>
          <input
            className={styles.input}
            id="send-subject"
            name="subject"
            defaultValue="Hello from Mailyard"
            required
          />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="send-schedule">
            Schedule (optional)
          </label>
          <input
            className={styles.input}
            id="send-schedule"
            name="scheduled_at"
            placeholder="in 5 minutes or 2026-12-01T10:00:00Z"
            autoComplete="off"
          />
        </div>
      </div>

      <div className={styles.field}>
        <label className={styles.label} htmlFor="send-html">
          HTML body
        </label>
        <textarea className={styles.textarea} id="send-html" name="html" defaultValue={SAMPLE_HTML} />
      </div>

      {state.error ? (
        <p className={styles.errorBox} role="alert">
          {state.error}
        </p>
      ) : null}

      {state.ok ? (
        <p className={styles.successBox} role="status">
          {state.message}
          {state.id ? (
            <>
              {' '}
              ·{' '}
              <a className={styles.inlineLink} href={`/admin/collections/emails/${state.id}`}>
                View message
              </a>
            </>
          ) : null}
        </p>
      ) : null}

      <div className={styles.formActions}>
        <button className={styles.button} type="submit" disabled={pending}>
          {pending ? 'Handing to the relay…' : 'Send message'}
        </button>
        <span className={styles.hint}>
          POST {appUrl}/emails · stored before delivery · relay from settings
        </span>
      </div>
    </form>
  )
}
