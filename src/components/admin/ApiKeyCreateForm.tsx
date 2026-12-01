'use client'

import { PayloadLink as Link } from '@payloadcms/ui'
import { useActionState, useState } from 'react'

import styles from './admin.module.css'
import { createApiKeyAction, type ApiKeyCreateState } from './api-key-actions'

const INITIAL: ApiKeyCreateState = { ok: false }

type DomainOption = { id: string; name: string }

export function ApiKeyCreateForm({ domains }: { domains: DomainOption[] }) {
  const [state, action, pending] = useActionState(createApiKeyAction, INITIAL)
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)

  async function copyToken() {
    if (!state.token) return
    try {
      await navigator.clipboard.writeText(state.token)
      setCopied(true)
      setCopyFailed(false)
    } catch {
      setCopied(false)
      setCopyFailed(true)
    }
  }

  if (state.ok && state.token) {
    return (
      <div className={styles.form}>
        <div className={styles.successBox} role="status">
          <strong>Key created.</strong> Copy the token now — it is not stored in readable form and
          cannot be shown again.
        </div>
        <code className={styles.tokenBox}>{state.token}</code>
        <div className={styles.formActions}>
          <button type="button" className={styles.button} onClick={copyToken}>
            {copied ? 'Copied' : 'Copy token'}
          </button>
          <Link className={styles.secondaryButton} href="/admin/collections/api-keys">
            View API keys
          </Link>
          <a className={styles.secondaryButton} href="/admin/api-keys/new">
            Create another
          </a>
        </div>
        {copyFailed ? (
          <p className={styles.errorBox} role="alert">
            Copy failed — select the token above and copy it manually.
          </p>
        ) : null}
        <p className={styles.hint}>
          Preview stored for identification: <span className={styles.mono}>{state.preview}</span>
        </p>
      </div>
    )
  }

  return (
    <form action={action} className={styles.form}>
      <div className={styles.formRow}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="key-name">
            Name
          </label>
          <input
            className={styles.input}
            id="key-name"
            name="name"
            placeholder="Production"
            autoComplete="off"
            required
          />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="key-permission">
            Permission
          </label>
          <select className={styles.input} id="key-permission" name="permission" defaultValue="full_access">
            <option value="full_access">Full access</option>
            <option value="sending_access">Sending access</option>
          </select>
        </div>
      </div>

      <div className={styles.field}>
        <label className={styles.label} htmlFor="key-domain">
          Domain restriction (optional)
        </label>
        <select className={styles.input} id="key-domain" name="domain" defaultValue="">
          <option value="">Any verified domain</option>
          {domains.map((domain) => (
            <option key={domain.id} value={domain.id}>
              {domain.name}
            </option>
          ))}
        </select>
        <p className={styles.hint}>
          Sending-only keys can be limited to one domain. Leave empty for the whole workspace.
        </p>
      </div>

      {state.error ? (
        <p className={styles.errorBox} role="alert">
          {state.error}
        </p>
      ) : null}

      <div className={styles.formActions}>
        <button className={styles.button} type="submit" disabled={pending}>
          {pending ? 'Creating…' : 'Create API key'}
        </button>
        <span className={styles.hint}>The token is shown once and stored as a SHA-256 hash.</span>
      </div>
    </form>
  )
}
