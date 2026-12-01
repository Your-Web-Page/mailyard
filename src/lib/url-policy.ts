/**
 * URLs the server fetches on a user's behalf (webhooks, attachment paths) must
 * not be able to reach internal services by default. HTTPS is required in
 * general; plain HTTP is tolerated for loopback hosts during development.
 *
 * Self-hosted deployments often run a webhook receiver or attachment host on
 * the same machine or LAN (n8n, a sidecar, a NAS). `MAILYARD_ALLOW_PRIVATE_OUTBOUND=true`
 * opts into those targets explicitly; it is off by default so an exposed
 * instance cannot be used to probe its own network.
 */
export function parseOutboundUrl(value: string): URL | null {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null

  const allowPrivate = process.env.MAILYARD_ALLOW_PRIVATE_OUTBOUND === 'true'
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  const isLoopback =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.endsWith('.localhost') ||
    /^127\./.test(host)

  if (isLoopback) {
    if (url.protocol === 'https:') return url
    return allowPrivate || process.env.NODE_ENV !== 'production' ? url : null
  }

  // Private ranges are reachable from the server but not from the public web.
  const isPrivateRange =
    /^(10\.|192\.168\.|169\.254\.)/.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  if (isPrivateRange) {
    return allowPrivate ? url : null
  }

  if (url.protocol !== 'https:') return null
  return url
}
