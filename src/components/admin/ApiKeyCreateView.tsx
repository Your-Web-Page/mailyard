import { DefaultTemplate } from '@payloadcms/ui/rsc'
import { Gutter, PayloadLink as Link } from '@payloadcms/ui'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import styles from './admin.module.css'
import { ApiKeyCreateForm } from './ApiKeyCreateForm'

/** Root view at /admin/api-keys/new. Native create is disabled for API keys. */
export async function ApiKeyCreateView({
  initPageResult,
  params,
  searchParams,
  user,
}: AdminViewServerProps) {
  const req = initPageResult?.req
  const payload = req?.payload

  if (!req?.user || !payload) redirect('/admin/login')
  if (req.user.role !== 'admin') redirect('/admin')

  let domains: { id: string; name: string }[] = []
  try {
    const result = await payload.find({
      collection: 'domains',
      limit: 100,
      depth: 0,
      sort: 'name',
      overrideAccess: true,
    })
    domains = result.docs.map((doc) => ({
      id: String((doc as Record<string, any>).id),
      name: String((doc as Record<string, any>).name ?? ''),
    }))
  } catch {
    domains = []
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
              <p className={styles.eyebrow}>Mailyard · developer</p>
              <h1 className={styles.title}>Create an API key</h1>
              <p className={styles.subtitle}>
                The full token is returned once and stored as a hash. Use it as a bearer token
                against the Resend-compatible API.
              </p>
            </div>
            <div className={styles.actions}>
              <Link className={styles.secondaryButton} href="/admin/collections/api-keys">
                All keys
              </Link>
            </div>
          </header>

          <div className={styles.card}>
            <ApiKeyCreateForm domains={domains} />
          </div>
        </div>
      </Gutter>
    </DefaultTemplate>
  )
}
