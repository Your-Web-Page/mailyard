'use client'

/**
 * Last-resort boundary. It replaces the root layout, so it must render its own
 * html/body and cannot rely on MUI providers being mounted.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          background: '#07070a',
          color: '#f4f5f7',
          fontFamily:
            'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
          padding: '24px',
        }}
      >
        <main style={{ maxWidth: 520 }}>
          <p
            style={{
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              fontSize: 12,
              color: '#9aa0ab',
              margin: '0 0 8px',
            }}
          >
            Mailyard
          </p>
          <h1 style={{ fontSize: 28, lineHeight: 1.2, margin: '0 0 12px' }}>
            The application failed to start this page
          </h1>
          <p style={{ color: '#9aa0ab', lineHeight: 1.6, margin: '0 0 20px' }}>
            The server could not render the document. Check the container log for the underlying
            error, then retry.
          </p>
          {error.digest ? (
            <p style={{ color: '#9aa0ab', fontSize: 12, margin: '0 0 20px' }}>
              Reference: {error.digest}
            </p>
          ) : null}
          <button
            type="button"
            onClick={reset}
            style={{
              border: 0,
              borderRadius: 8,
              padding: '10px 18px',
              background: '#b6f36a',
              color: '#0b0f06',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  )
}
