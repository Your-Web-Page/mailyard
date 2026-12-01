import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'

import { LinkButton } from '@/components/ui/LinkButton'

export default function NotFound() {
  return (
    <Box sx={{ maxWidth: 560, mx: 'auto', px: 3, py: { xs: 10, md: 16 }, textAlign: 'center' }}>
      <Typography sx={{ fontFamily: 'monospace', fontSize: '0.75rem', color: 'primary.main', letterSpacing: '0.14em' }}>
        404
      </Typography>
      <Typography variant="h3" sx={{ mt: 1.5, fontWeight: 700, letterSpacing: '-0.03em' }}>
        That page does not exist
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5, mb: 3 }}>
        The link may be outdated. The API reference and dashboard are both one click away.
      </Typography>
      <LinkButton href="/" variant="contained" startIcon={<ArrowBackRoundedIcon sx={{ fontSize: 16 }} />}>
        Back to the site
      </LinkButton>
    </Box>
  )
}