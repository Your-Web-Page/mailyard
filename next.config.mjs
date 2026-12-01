import { withPayload } from '@payloadcms/next/withPayload'

const isDev = process.env.NODE_ENV !== 'production'

// Next and MUI both ship inline bootstrap scripts/styles, so 'unsafe-inline' is
// required. Everything else is locked to the app's own origin; the policy's job
// is to stop injected third-party script/iframe/form targets, not to be a nonce
// showcase that breaks the Payload admin.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? ' ws: wss:' : ''}`,
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "frame-src 'self' blob:",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ')

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Do not advertise the framework version.
  poweredByHeader: false,
  // Local previews are opened on both spellings; without this Next blocks its dev
  // client (HMR, fonts) on the alias and the page never hydrates.
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  serverExternalPackages: ['nodemailer'],
  experimental: {
    serverActions: {
      bodySizeLimit: '2mb',
    },
  },
  async redirects() {
    // The dashboard now lives inside the Payload admin. Map the old deep links
    // to their collections so bookmarks keep their destination.
    const dashboard = [
      ['/dashboard/send', '/admin/send'],
      ['/dashboard/emails/:id', '/admin/collections/emails/:id'],
      ['/dashboard/emails', '/admin/collections/emails'],
      ['/dashboard/domains/:id', '/admin/collections/domains/:id'],
      ['/dashboard/domains', '/admin/collections/domains'],
      ['/dashboard/api-keys', '/admin/collections/api-keys'],
      ['/dashboard/audiences/:id', '/admin/collections/audiences/:id'],
      ['/dashboard/audiences', '/admin/collections/audiences'],
      ['/dashboard/broadcasts/:id', '/admin/collections/broadcasts/:id'],
      ['/dashboard/broadcasts', '/admin/collections/broadcasts'],
      ['/dashboard/webhooks/:id', '/admin/collections/webhooks/:id'],
      ['/dashboard/webhooks', '/admin/collections/webhooks'],
      ['/dashboard/logs', '/admin/collections/api-logs'],
      ['/dashboard/settings', '/admin/globals/settings'],
      ['/dashboard', '/admin'],
      ['/login', '/admin/login'],
      ['/signup', '/admin/login'],
    ]

    return [
      ...dashboard.map(([source, destination]) => ({ source, destination, permanent: false })),
      { source: '/dashboard/:path*', destination: '/admin', permanent: false },
    ]
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: contentSecurityPolicy },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
          },
          // Browsers only honour HSTS over HTTPS, so plain-HTTP self-hosting is
          // unaffected; TLS deployments get the upgrade for a year.
          { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'X-DNS-Prefetch-Control', value: 'off' },
        ],
      },
    ]
  },
}

export default withPayload(nextConfig)
