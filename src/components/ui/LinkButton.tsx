'use client'

import Button, { type ButtonProps } from '@mui/material/Button'
import Link from 'next/link'

type LinkButtonProps = Omit<ButtonProps, 'component' | 'href'> & {
  href: string
  prefetch?: boolean
}

export function LinkButton({ href, prefetch, ...rest }: LinkButtonProps) {
  return <Button component={Link as any} href={href} prefetch={prefetch} {...rest} />
}