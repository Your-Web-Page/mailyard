import type { MetadataRoute } from 'next'

import { getAppUrl } from '@/lib/env'

export const dynamic = 'force-dynamic'

export default function sitemap(): MetadataRoute.Sitemap {
  const base = getAppUrl()
  return [
    { url: `${base}/`, changeFrequency: 'monthly', priority: 1 },
    { url: `${base}/docs`, changeFrequency: 'monthly', priority: 0.7 },
  ]
}
