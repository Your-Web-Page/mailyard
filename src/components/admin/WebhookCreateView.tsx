import { DefaultTemplate } from '@payloadcms/ui/rsc'
import { Gutter, PayloadLink as Link } from '@payloadcms/ui'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import styles from './admin.module.css'
import { WebhookCreateForm } from './WebhookCreateForm'

/** Root view at /admin/webhooks/new. Native create is disabled for webhooks. */
export async function WebhookCreateView({
  initPageResult,
  params,
  searchParams,
  user,
}: AdminViewServerProps) {
  const req = initPageResult?.req
  const payload = req?.payload

  if (!req?.user || !payload) redirect('/admin/login')
  if (req.user.role !== 'admin') redirect('/admin')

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
              <p className={styles.eyebrow}>Mailyard · developer</p>
              <h1 className={styles.title}>Register a webhook</h1>
              <p className={styles.subtitle}>
                Signed deliveries for email, contact and domain events. Failed deliveries retry with
                the policy in Settings.
              </p>
            </div>
            <div className={styles.actions}>
              <Link className={styles.secondaryButton} href="/admin/collections/webhooks">
                All webhooks
              </Link>
            </div>
          </header>

          <div className={styles.card}>
            <WebhookCreateForm />
          </div>
        </div>
      </Gutter>
    </DefaultTemplate>
  )
}
