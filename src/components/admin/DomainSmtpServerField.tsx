'use client'

import { useField } from '@payloadcms/ui'
import { useEffect, useState, type ReactNode } from 'react'

import styles from './admin.module.css'

type DomainSmtpServerFieldProps = {
  field: { label?: string; admin?: { description?: string } }
  path: string
}

type ServerOption = {
  id: string
  name: string
  host: string
  port: number
  enabled: boolean
  default: boolean
  status: string
}

/**
 * The domain's SMTP server picker. It reads the servers the operator added under
 * Configuration → Smtp servers, so the list grows from the admin panel rather than
 * from a deployment, and it names the relay the domain will actually use.
 */
export function DomainSmtpServerField({ field, path }: DomainSmtpServerFieldProps): ReactNode {
  const { value, setValue, showError, errorMessage } = useField<unknown>({ path })
  const [servers, setServers] = useState<ServerOption[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch('/api/smtp-servers?limit=200&depth=0&sort=name', { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) throw new Error('The admin API rejected the request.')
        return (await response.json()) as { docs?: ServerOption[] }
      })
      .then((body) => {
        if (!cancelled) setServers(body.docs ?? [])
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setServers([])
          setLoadError(error instanceof Error ? error.message : 'Could not load SMTP servers.')
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  const selectedId =
    value && typeof value === 'object' ? String((value as { id?: unknown }).id ?? '') : String(value ?? '')
  const current = servers?.find((server) => String(server.id) === String(selectedId ?? ''))
  const fallback = servers?.find((server) => server.enabled && server.default)

  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor="domain-smtp-server">
        {field.label || 'SMTP server'}
      </label>
      <select
        id="domain-smtp-server"
        className={styles.input}
        value={String(selectedId ?? '')}
        onChange={(event) => setValue(event.target.value || null)}
      >
        <option value="">Default server{fallback ? ` — ${fallback.name}` : ''}</option>
        {(servers ?? []).map((server) => (
          <option key={server.id} value={server.id}>
            {server.name} ({server.host}:{server.port}){server.enabled ? '' : ' — disabled'}
          </option>
        ))}
      </select>

      {servers === null ? (
        <p className={styles.hint}>Reading servers…</p>
      ) : servers.length === 0 ? (
        <p className={styles.errorBox} role="alert">
          No SMTP server exists yet. Add one under Configuration → Smtp servers; sending stays
          disabled until then.
        </p>
      ) : (
        <p className={styles.hint}>
          {current
            ? `Mail from this domain is handed to ${current.name} (${current.host}:${current.port}), checked ${
                current.status === 'verified' ? 'and reachable' : 'but not reachable yet'
              }.`
            : fallback
              ? `Mail from this domain uses the default server, ${fallback.name}.`
              : 'No server is marked as default yet. Set one under Configuration → Smtp servers.'}
          {field.admin?.description ? ` ${field.admin.description}` : ''}
        </p>
      )}

      {loadError ? (
        <p className={styles.errorBox} role="alert">
          {loadError}
        </p>
      ) : null}
      {showError && errorMessage ? (
        <p className={styles.errorBox} role="alert">
          {errorMessage}
        </p>
      ) : null}
    </div>
  )
}
