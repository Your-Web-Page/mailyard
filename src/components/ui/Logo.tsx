import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'

export function LogoMark({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3.5 7.6 12 3l8.5 4.6v8.8L12 21l-8.5-4.6V7.6Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="m4.2 8 7.8 4.4L19.8 8M12 12.4V20" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  )
}

export function Logo({ href = '/', large = false }: { href?: string; large?: boolean }) {
  return (
    <Box
      component="a"
      href={href}
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 1.1,
        color: 'text.primary',
        textDecoration: 'none',
        flex: '0 0 auto',
      }}
    >
      <Box
        sx={{
          width: large ? 34 : 28,
          height: large ? 34 : 28,
          borderRadius: 2,
          bgcolor: 'primary.main',
          color: 'primary.contrastText',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <LogoMark size={large ? 19 : 16} />
      </Box>
      <Typography
        component="span"
        sx={{ fontWeight: 700, letterSpacing: '-0.035em', fontSize: large ? 20 : 16, lineHeight: 1 }}
      >
        Mailyard
      </Typography>
    </Box>
  )
}