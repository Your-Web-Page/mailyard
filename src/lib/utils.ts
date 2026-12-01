const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/

export function isValidEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim())
}

/**
 * Resend accepts `a@b.com`, `Name <a@b.com>` and arrays of either.
 * Returns a clean, de-duplicated list of strings (display names preserved).
 */
export function normalizeRecipients(input: unknown): string[] | null {
  if (input == null) return []
  const raw = Array.isArray(input) ? input : [input]
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') return null
    const trimmed = item.trim()
    if (!trimmed) return null
    if (!isValidEmail(parseAddress(trimmed).email)) return null
    if (!out.includes(trimmed)) out.push(trimmed)
  }
  return out
}

export function parseAddress(input: string): { name: string | null; email: string } {
  const trimmed = String(input ?? '').trim()
  const angled = /^(.*?)\s*<([^>]+)>\s*$/.exec(trimmed)
  if (angled) {
    const name = angled[1].replace(/^"|"$/g, '').trim()
    return { name: name || null, email: angled[2].trim().toLowerCase() }
  }
  return { name: null, email: trimmed.toLowerCase() }
}

export function domainOf(email: string): string {
  const { email: clean } = parseAddress(email)
  const at = clean.lastIndexOf('@')
  return at === -1 ? '' : clean.slice(at + 1)
}

const BLOCK_TAGS = /<\/(p|div|h1|h2|h3|h4|h5|h6|li|tr|table|blockquote|section|article)>/gi

export function htmlToText(html: string): string {
  if (!html) return ''
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<head[\s\S]*?<\/head>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(BLOCK_TAGS, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const UNIT_MS: Record<string, number> = {
  second: 1000,
  sec: 1000,
  minute: 60_000,
  min: 60_000,
  hour: 3_600_000,
  hr: 3_600_000,
  day: 86_400_000,
  week: 604_800_000,
}

/**
 * Resend accepts natural language (`in 1 min`) or ISO 8601 for `scheduled_at`.
 * Returns null when the value cannot be understood.
 */
export function parseScheduledAt(value: unknown, now: number = Date.now()): Date | null {
  if (value == null || value === '') return null
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  const relative = /^in\s+(\d+)\s*(second|sec|minute|min|hour|hr|day|week)s?$/i.exec(trimmed)
  if (relative) {
    const amount = Number(relative[1])
    const unit = UNIT_MS[relative[2].toLowerCase()]
    if (!unit) return null
    return new Date(now + amount * unit)
  }
  const date = new Date(trimmed)
  return Number.isNaN(date.getTime()) ? null : date
}

/** Accepts Resend's `[{ name, value }]` tag array or a plain object. */
export function normalizeTags(input: unknown): Record<string, string> | null {
  if (input == null) return {}
  if (Array.isArray(input)) {
    const out: Record<string, string> = {}
    for (const item of input) {
      if (!item || typeof item !== 'object') return null
      const name = (item as { name?: unknown }).name
      const value = (item as { value?: unknown }).value
      if (typeof name !== 'string' || typeof value !== 'string') return null
      out[name] = value
    }
    return out
  }
  if (typeof input === 'object') {
    const out: Record<string, string> = {}
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      if (typeof value !== 'string') return null
      out[key] = value
    }
    return out
  }
  return null
}

export function formatDateTime(value?: string | Date | null): string {
  if (!value) return '—'
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date)
}

export function formatDateShort(value?: string | Date | null): string {
  if (!value) return '—'
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date)
}

export function relativeTime(value?: string | Date | null): string {
  if (!value) return '—'
  const date = typeof value === 'string' ? new Date(value) : value
  const diff = date.getTime() - Date.now()
  const abs = Math.abs(diff)
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  if (abs < 60_000) return rtf.format(Math.round(diff / 1000), 'second')
  if (abs < 3_600_000) return rtf.format(Math.round(diff / 60_000), 'minute')
  if (abs < 86_400_000) return rtf.format(Math.round(diff / 3_600_000), 'hour')
  return rtf.format(Math.round(diff / 86_400_000), 'day')
}

export function truncate(value: string, length = 60): string {
  if (!value) return ''
  return value.length > length ? `${value.slice(0, length - 1)}…` : value
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`
}

export function className(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ')
}
