'use client'

import { AppBar, Box, Button, Stack, Toolbar } from '@mui/material'
import Link from 'next/link'

import { Logo } from '@/components/ui/Logo'

export function SiteHeader({ active }: { active?: 'home' | 'docs' }) {
  return (
    <AppBar position="sticky" sx={{ top: 0 }}>
      <Toolbar sx={{ maxWidth: 1180, width: '100%', mx: 'auto', px: { xs: 2, md: 3 }, minHeight: 62, gap: 2 }}>
        <Logo />
        <Box sx={{ flex: 1 }} />
        <Stack direction="row" spacing={{ xs: 0.5, sm: 1.5 }} sx={{ alignItems: 'center' }}>
          <Button component={Link} href="/docs" size="small" variant="text" sx={{ color: active === 'docs' ? 'text.primary' : 'text.secondary' }}>
            Documentation
          </Button>
          <Button component={Link} href="/admin/login" size="small" variant="text" sx={{ color: 'text.secondary', display: { xs: 'none', sm: 'inline-flex' } }}>
            Sign in
          </Button>
          <Button component={Link} href="/admin" size="small" variant="contained">
            Open admin
          </Button>
        </Stack>
      </Toolbar>
    </AppBar>
  )
}

export function SiteFooter() {
  return (
    <Box component="footer" sx={{ borderTop: '1px solid', borderColor: 'divider', mt: 10 }}>
      <Box
        sx={{
          maxWidth: 1180,
          mx: 'auto',
          px: { xs: 2, md: 3 },
          py: 4,
          display: 'flex',
          flexWrap: 'wrap',
          gap: 2,
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Logo />
        <Stack direction="row" spacing={2.5}>
          <Button component={Link} href="/docs" size="small" variant="text" sx={{ color: 'text.secondary' }}>
            API reference
          </Button>
          <Button component={Link} href="/admin" size="small" variant="text" sx={{ color: 'text.secondary' }}>
            Admin panel
          </Button>
        </Stack>
      </Box>
    </Box>
  )
}