'use client'

import { Box, Button, Stack, Typography } from '@mui/material'
import { useEffect } from 'react'

/** Keeps a failed render inside the app shell instead of Next's blank error page. */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('[mailyard] page error:', error)
  }, [error])

  return (
    <Box sx={{ minHeight: '60vh', display: 'grid', placeItems: 'center', px: 3, py: 10 }}>
      <Stack spacing={2} sx={{ alignItems: 'flex-start', maxWidth: 520 }}>
        <Typography variant="overline" color="text.secondary">
          Request failed
        </Typography>
        <Typography variant="h4" component="h1">
          This page could not be rendered
        </Typography>
        <Typography color="text.secondary">
          The server returned an error while building this view. Retrying is safe. If it keeps
          happening, check that MongoDB is reachable from the app and look at the server log.
        </Typography>
        {error.digest ? (
          <Typography variant="caption" color="text.secondary">
            Reference: {error.digest}
          </Typography>
        ) : null}
        <Button variant="contained" onClick={reset}>
          Try again
        </Button>
      </Stack>
    </Box>
  )
}
