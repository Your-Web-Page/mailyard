import { DefaultTemplate } from '@payloadcms/ui/rsc'
import { Gutter, PayloadLink as Link } from '@payloadcms/ui'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import { getAppUrl } from '@/lib/env'
import { workspaceSettings } from '@/lib/smtp'

import styles from './admin.module.css'
import { SendForm } from './SendForm'

/**
 * A new root view at /admin/send. Custom root views are public and unwrapped by
 * default, so it is rendered inside Payload's DefaultTemplate and checks the
 * session and admin role before reading anything.
 */
export async function SendView({
  initPageResult,
  params,
  searchParams,
  user,
}: AdminViewServerProps) {
  const req = initPageResult?.req
  const payload = req?.payload

  if (!req?.user || !payload) redirect('/admin/login')
  if (req.user.role !== 'admin') redirect('/admin/account')

  let defaultFrom = ''
  try {
    const settings = await workspaceSettings(payload)
    defaultFrom = settings.fromEmail
      ? settings.fromName
        ? `${settings.fromName} <${settings.fromEmail}>`
        : settings.fromEmail
      : ''
  } catch {
    defaultFrom = ''
  }

  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={initPageResult.locale}
      params={params}
      payload={payload}
      permissions={initPageResult.permissions}
      searchParams={searchParams}
      user={user}
      visibleEntities={initPageResult.visibleEntities}
    >
      <Gutter>
        <div className={styles.page}>
          <header className={styles.header}>
            <div>
              <p className={styles.eyebrow}>Mailyard · compose</p>
              <h1 className={styles.title}>Send a message</h1>
              <p className={styles.subtitle}>
                Stored in MongoDB first, then handed to the workspace relay. Scheduling uses the
                same worker as <span className={styles.mono}>POST /emails</span>.
              </p>
            </div>
            <div className={styles.actions}>
              <Link className={styles.secondaryButton} href="/admin/collections/emails">
                All messages
              </Link>
            </div>
          </header>

          <div className={styles.card}>
            <SendForm defaultFrom={defaultFrom} appUrl={getAppUrl()} />
          </div>
        </div>
      </Gutter>
    </DefaultTemplate>
  )
}
