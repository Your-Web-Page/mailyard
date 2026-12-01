import Box from '@mui/material/Box'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import { CopyButton } from './CopyButton'

/** Code sample with a copy action. */
export function CodeBlock({ title, code }: { title?: string; code: string }) {
  return (
    <Paper sx={{ overflow: 'hidden', my: 2 }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
          px: 2,
          py: 0.75,
          borderBottom: '1px solid',
          borderColor: 'divider',
          bgcolor: 'rgba(255,255,255,0.015)',
        }}
      >
        <Typography
          variant="caption"
          sx={{ color: 'text.secondary', fontSize: '0.7rem', letterSpacing: '0.04em' }}
        >
          {title ?? 'Example'}
        </Typography>
        <CopyButton value={code} />
      </Box>
      <Box
        component="pre"
        sx={{
          m: 0,
          px: 2.25,
          py: 1.75,
          overflowX: 'auto',
          fontSize: '0.76rem',
          lineHeight: 1.7,
          fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
          color: '#d6d6e2',
        }}
      >
        <code>{code}</code>
      </Box>
    </Paper>
  )
}