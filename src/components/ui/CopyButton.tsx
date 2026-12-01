'use client'

import Check from '@mui/icons-material/Check'
import ContentCopy from '@mui/icons-material/ContentCopy'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import { useState } from 'react'

export function CopyButton({
  value,
  label = 'Copy',
  size = 'small',
}: {
  value: string
  label?: string
  size?: 'small' | 'medium'
}) {
  const [copied, setCopied] = useState(false)

  return (
    <Tooltip title={copied ? 'Copied' : label}>
      <IconButton
        size={size}
        aria-label={label}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          } catch {
            setCopied(false)
          }
        }}
        sx={{ color: copied ? 'success.main' : 'text.secondary' }}
      >
        {copied ? <Check fontSize="inherit" /> : <ContentCopy fontSize="inherit" />}
      </IconButton>
    </Tooltip>
  )
}