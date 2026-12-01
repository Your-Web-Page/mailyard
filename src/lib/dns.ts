/**
 * DNS records surfaced by the Domains API for Resend parity.
 *
 * Mailyard does not require them: the SMTP relay authenticates the message
 * with its own DKIM signature, so these entries are informational.
 */
export function buildDnsRecords(domainName: string, relayHost?: string | null, verified = false) {
  const status = verified ? ('verified' as const) : ('pending' as const)
  const relay = (relayHost ?? '').replace(/^\[|\]$/g, '')
  // SPF needs `ip4:` for a literal address; `include:` only accepts a domain.
  const isIp = /^[\d.]+$/.test(relay) || relay.includes(':')
  const spfInclude = relay
    ? `${isIp ? 'ip4' : 'include'}:${relay}`
    : `include:_spf.${domainName}`
  return [
    {
      record: 'SPF',
      name: domainName,
      value: `v=spf1 ${spfInclude} ~all`,
      type: 'TXT',
      ttl: 'Auto',
      status,
    },
    {
      record: 'DMARC',
      name: `_dmarc.${domainName}`,
      value: 'v=DMARC1; p=none; adkim=r; aspf=r;',
      type: 'TXT',
      ttl: 'Auto',
      status,
    },
  ]
}
