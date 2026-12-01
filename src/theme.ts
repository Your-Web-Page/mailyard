import { createTheme } from '@mui/material/styles'

const accent = '#c9f75a'
const surface = '#0d0d12'
const line = 'rgba(255, 255, 255, 0.08)'

export const theme = createTheme({
  cssVariables: true,
  palette: {
    mode: 'dark',
    primary: { main: accent, contrastText: '#0a0b06' },
    secondary: { main: '#8aa8ff' },
    background: { default: '#07070a', paper: surface },
    divider: line,
    text: { primary: '#f4f4f8', secondary: '#a4a4b6' },
    success: { main: '#5ee0a0' },
    warning: { main: '#f2c14e' },
    error: { main: '#ff6b6b' },
    info: { main: '#8aa8ff' },
  },
  shape: { borderRadius: 12 },
  typography: {
    fontFamily:
      '"Inter", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif',
    h1: { fontSize: 'clamp(2.2rem, 5vw, 3.5rem)', fontWeight: 700, letterSpacing: '-0.045em', lineHeight: 1.04 },
    h2: { fontSize: 'clamp(1.6rem, 3vw, 2.25rem)', fontWeight: 700, letterSpacing: '-0.035em' },
    h3: { fontSize: '1.15rem', fontWeight: 650, letterSpacing: '-0.02em' },
    h4: { fontSize: '1rem', fontWeight: 600 },
    body1: { fontSize: '0.9rem', lineHeight: 1.65 },
    body2: { fontSize: '0.82rem', lineHeight: 1.6 },
    button: { textTransform: 'none', fontWeight: 600, letterSpacing: 0 },
    overline: { fontSize: '0.68rem', letterSpacing: '0.12em', fontWeight: 600 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: { backgroundColor: '#07070a', minHeight: '100vh' },
        '::selection': { background: 'rgba(201, 247, 90, 0.28)' },
        '*::-webkit-scrollbar': { width: 10, height: 10 },
        '*::-webkit-scrollbar-thumb': {
          background: 'rgba(255,255,255,0.12)',
          borderRadius: 8,
          border: '2px solid transparent',
          backgroundClip: 'content-box',
        },
      },
    },
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: { backgroundImage: 'none', border: `1px solid ${line}` },
      },
    },
    MuiAppBar: {
      defaultProps: { elevation: 0, color: 'transparent' },
      styleOverrides: {
        root: {
          backgroundColor: 'rgba(7, 7, 10, 0.82)',
          backdropFilter: 'blur(12px)',
          borderBottom: `1px solid ${line}`,
          backgroundImage: 'none',
        },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: { borderRadius: 9, paddingInline: 16, fontSize: '0.82rem', minHeight: 36 },
        sizeSmall: { minHeight: 30, paddingInline: 10, fontSize: '0.76rem' },
      },
    },
    MuiTextField: { defaultProps: { size: 'small', fullWidth: true } },
    MuiSelect: { defaultProps: { size: 'small' } },
    MuiTableCell: {
      styleOverrides: {
        root: { borderColor: line, padding: '11px 16px', fontSize: '0.82rem' },
        head: {
          fontSize: '0.64rem',
          letterSpacing: '0.1em',
          textTransform: 'uppercase',
          color: '#8b8b9e',
          fontWeight: 600,
          whiteSpace: 'nowrap',
        },
      },
    },
    MuiChip: {
      defaultProps: { size: 'small', variant: 'outlined' },
      styleOverrides: {
        root: { height: 23, fontSize: '0.68rem', letterSpacing: '0.01em' },
        label: { paddingInline: 8 },
      },
    },
    MuiTab: { styleOverrides: { root: { textTransform: 'none', minHeight: 42, fontSize: '0.8rem' } } },
    MuiTabs: { styleOverrides: { indicator: { height: 2 } } },
    MuiTooltip: {
      defaultProps: { arrow: true },
      styleOverrides: {
        tooltip: { backgroundColor: '#1a1a22', border: `1px solid ${line}`, fontSize: '0.72rem' },
        arrow: { color: '#1a1a22' },
      },
    },
    MuiAlert: {
      styleOverrides: {
        root: { borderRadius: 10, fontSize: '0.8rem', border: '1px solid currentColor' },
      },
    },
    MuiListItemButton: {
      styleOverrides: {
        root: { borderRadius: 9, minHeight: 38, '&.Mui-selected': { backgroundColor: 'rgba(201, 247, 90, 0.1)' } },
      },
    },
    MuiDrawer: {
      styleOverrides: { paper: { backgroundImage: 'none' } },
    },
    MuiLink: { defaultProps: { underline: 'hover' } },
  },
})