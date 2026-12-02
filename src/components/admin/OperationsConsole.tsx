'use client'

import { PayloadLink as Link, useRouter } from '@payloadcms/ui'
import { useCallback, useEffect, useState, type ReactNode } from 'react'

import styles from './admin.module.css'
import { sendBroadcastAction, type BroadcastActionResult } from './broadcast-actions'
import { verifyDomainAction, type DomainActionResult } from './domain-actions'

type DomainRow = {
  id: string
  name: string
  status: string
}

type BroadcastRow = {
  id: string
  name?: string | null
  subject?: string | null
}

type ListResponse<T> = {
  docs?: T[]
  totalDocs?: number
  hasNextPage?: boolean
}

type Notice = DomainActionResult | BroadcastActionResult

const PAGE_SIZE = 50

type QueueSectionProps<T> = {
  title: string
  total: number
  items: T[]
  loading: boolean
  empty: string
  loadingLabel: string
  page: number
  hasNext: boolean
  onPrevious: () => void
  onNext: () => void
  getKey: (item: T) => string
  renderItem: (item: T) => ReactNode
}

function QueueSection<T>({
  title,
  total,
  items,
  loading,
  empty,
  loadingLabel,
  page,
  hasNext,
  onPrevious,
  onNext,
  getKey,
  renderItem,
}: QueueSectionProps<T>) {
  return (
    <section className={styles.card}>
      <div className={styles.cardHeader}>
        <h2 className={styles.cardTitle}>{title}</h2>
        <span className={styles.countBadge}>{total}</span>
      </div>
      {loading ? (
        <p className={styles.empty}>{loadingLabel}</p>
      ) : total === 0 ? (
        <p className={styles.empty}>{empty}</p>
      ) : (
        <ul className={styles.operationsList}>
          {items.map((item) => (
            <li key={getKey(item)} className={styles.operationsRow}>
              {renderItem(item)}
            </li>
          ))}
        </ul>
      )}
      {total > PAGE_SIZE ? (
        <div className={styles.operationsPagination}>
          <button
            type="button"
            className={styles.secondaryButton}
            disabled={page <= 1 || loading}
            onClick={onPrevious}
          >
            Previous
          </button>
          <span>
            Page {page} of {Math.max(1, Math.ceil(total / PAGE_SIZE))}
          </span>
          <button
            type="button"
            className={styles.secondaryButton}
            disabled={!hasNext || loading}
            onClick={onNext}
          >
            Next
          </button>
        </div>
      ) : null}
    </section>
  )
}

/**
 * Lives in the Operations global. It calls the admin-only server actions and
 * reads the admin REST API with the signed-in cookie for the queue.
 */
export function OperationsConsole() {
  const router = useRouter()
  const [domains, setDomains] = useState<DomainRow[]>([])
  const [broadcasts, setBroadcasts] = useState<BroadcastRow[]>([])
  const [domainPage, setDomainPage] = useState(1)
  const [broadcastPage, setBroadcastPage] = useState(1)
  const [domainTotal, setDomainTotal] = useState(0)
  const [broadcastTotal, setBroadcastTotal] = useState(0)
  const [domainHasNext, setDomainHasNext] = useState(false)
  const [broadcastHasNext, setBroadcastHasNext] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)

  const load = useCallback(async (nextDomainPage = 1, nextBroadcastPage = 1) => {
    setLoading(true)
    setLoadError(null)
    try {
      const domainQuery = new URLSearchParams({
        limit: String(PAGE_SIZE),
        page: String(nextDomainPage),
        depth: '0',
        sort: 'name',
        'where[status][not_equals]': 'verified',
      })
      const broadcastQuery = new URLSearchParams({
        limit: String(PAGE_SIZE),
        page: String(nextBroadcastPage),
        depth: '0',
        sort: '-createdAt',
        'where[status][equals]': 'draft',
      })

      const [domainResponse, broadcastResponse] = await Promise.all([
        fetch(`/api/domains?${domainQuery.toString()}`, { credentials: 'include' }),
        fetch(`/api/broadcasts?${broadcastQuery.toString()}`, { credentials: 'include' }),
      ])
      if (!domainResponse.ok || !broadcastResponse.ok) {
        throw new Error('The admin API rejected the request.')
      }

      const domainBody = (await domainResponse.json()) as ListResponse<DomainRow>
      const broadcastBody = (await broadcastResponse.json()) as ListResponse<BroadcastRow>
      const nextDomains = domainBody.docs ?? []
      const nextBroadcasts = broadcastBody.docs ?? []

      setDomains(nextDomains)
      setBroadcasts(nextBroadcasts)
      setDomainPage(nextDomainPage)
      setBroadcastPage(nextBroadcastPage)
      setDomainTotal(domainBody.totalDocs ?? nextDomains.length)
      setBroadcastTotal(broadcastBody.totalDocs ?? nextBroadcasts.length)
      setDomainHasNext(Boolean(domainBody.hasNextPage))
      setBroadcastHasNext(Boolean(broadcastBody.hasNextPage))
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : 'Could not load the operations queue.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function verify(domain: DomainRow) {
    setBusy(`domain:${domain.id}`)
    setNotice(null)
    try {
      const result = await verifyDomainAction(domain.id)
      setNotice(result)
      if (result.ok) {
        await load()
        router.refresh()
      }
    } catch (error) {
      setNotice({
        ok: false,
        message: error instanceof Error ? error.message : 'The relay check could not run.',
      })
    } finally {
      setBusy(null)
    }
  }

  async function send(broadcast: BroadcastRow) {
    if (!window.confirm('Send this broadcast to every subscribed contact now?')) return
    setBusy(`broadcast:${broadcast.id}`)
    setNotice(null)
    try {
      const result = await sendBroadcastAction(broadcast.id)
      setNotice(result)
      if (result.ok || result.completed) {
        await load()
        router.refresh()
      }
    } catch (error) {
      setNotice({
        ok: false,
        message: error instanceof Error ? error.message : 'The broadcast could not be sent.',
      })
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className={styles.operations}>
      <header className={styles.operationsHeader}>
        <div>
          <p className={styles.eyebrow}>Operations queue</p>
          <h2 className={styles.operationsTitle}>What needs attention</h2>
          <p className={styles.subtitle}>
            These actions live here instead of on collection edit screens. Refresh re-reads only the
            current queue page.
          </p>
        </div>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={() => void load(domainPage, broadcastPage)}
          disabled={loading}
        >
          {loading ? 'Refreshing…' : 'Refresh queue'}
        </button>
      </header>

      {loadError ? (
        <p className={styles.errorBox} role="alert">
          {loadError}
        </p>
      ) : null}

      {notice ? (
        <p
          className={notice.ok ? styles.successBox : styles.errorBox}
          role={notice.ok ? 'status' : 'alert'}
        >
          {notice.message}
        </p>
      ) : null}

      <div className={styles.operationsGrid}>
        <QueueSection
          title="Domains to verify"
          total={domainTotal}
          items={domains}
          loading={loading}
          loadingLabel="Reading domains…"
          empty="Every domain has a passing relay check."
          page={domainPage}
          hasNext={domainHasNext}
          onPrevious={() => void load(domainPage - 1, broadcastPage)}
          onNext={() => void load(domainPage + 1, broadcastPage)}
          getKey={(domain) => domain.id}
          renderItem={(domain) => (
            <>
              <div>
                <p className={styles.rowTitle}>{domain.name}</p>
                <p className={styles.rowHint}>Status: {domain.status.replaceAll('_', ' ')}</p>
              </div>
              <button
                type="button"
                className={styles.button}
                disabled={busy === `domain:${domain.id}`}
                onClick={() => void verify(domain)}
              >
                {busy === `domain:${domain.id}` ? 'Checking…' : 'Verify relay'}
              </button>
            </>
          )}
        />

        <QueueSection
          title="Broadcast drafts"
          total={broadcastTotal}
          items={broadcasts}
          loading={loading}
          loadingLabel="Reading broadcasts…"
          empty="No draft broadcasts are waiting to send."
          page={broadcastPage}
          hasNext={broadcastHasNext}
          onPrevious={() => void load(domainPage, broadcastPage - 1)}
          onNext={() => void load(domainPage, broadcastPage + 1)}
          getKey={(broadcast) => broadcast.id}
          renderItem={(broadcast) => (
            <>
              <div>
                <p className={styles.rowTitle}>{broadcast.name || 'Untitled broadcast'}</p>
                <p className={styles.rowHint}>{broadcast.subject || 'No subject yet'}</p>
              </div>
              <button
                type="button"
                className={styles.button}
                disabled={busy === `broadcast:${broadcast.id}`}
                onClick={() => void send(broadcast)}
              >
                {busy === `broadcast:${broadcast.id}` ? 'Sending…' : 'Send now'}
              </button>
            </>
          )}
        />
      </div>

      <div className={styles.operationsLinks}>
        <Link href="/admin/send">Send email</Link>
        <Link href="/admin/api-keys/new">Create an API key</Link>
        <Link href="/admin/webhooks/new">Register a webhook</Link>
        <Link href="/admin/collections/smtp-servers/create">Add an SMTP server</Link>
        <Link href="/admin/collections/domains/create">Add a domain</Link>
        <Link href="/admin/collections/broadcasts/create">Create a broadcast</Link>
        <Link href="/admin/globals/settings">SMTP settings</Link>
      </div>
    </section>
  )
}
