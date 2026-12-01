import { getPayload } from 'payload'
import config from '@payload-config'
import { cookies, headers } from 'next/headers'

export async function getSession() {
  const payload = await getPayload({ config })
  const requestHeaders = await headers()
  const { user } = await payload.auth({ headers: requestHeaders, canSetHeaders: false })
  if (user) return { payload, user }

  // Payload rejects cookie auth when Origin is not in its CSRF allowlist, which makes
  // dashboards unreachable from a second hostname (127.0.0.1 vs localhost, aliases,
  // preview URLs). Server Actions are already same-origin checked by Next, so verify
  // the HttpOnly token directly instead of relying on the browser Origin header.
  const token = (await cookies()).get('payload-token')?.value
  if (!token) return { payload, user: null }

  const authHeaders = new Headers(requestHeaders)
  authHeaders.delete('cookie')
  authHeaders.set('Authorization', `JWT ${token}`)
  const fallback = await payload.auth({ headers: authHeaders, canSetHeaders: false })
  return { payload, user: fallback.user }
}
