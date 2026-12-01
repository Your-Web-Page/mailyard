import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'

import { Providers } from '@/components/providers/Providers'

export const metadata: Metadata = {
  title: {
    default: 'Mailyard — self-hosted email API',
    template: '%s · Mailyard',
  },
  description:
    'A self-hosted transactional email API and operations dashboard. core Resend-compatible endpoints, Payload CMS + MongoDB storage, delivery through your own SMTP relay.',
}

export const viewport: Viewport = {
  themeColor: '#07070a',
  colorScheme: 'dark',
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}