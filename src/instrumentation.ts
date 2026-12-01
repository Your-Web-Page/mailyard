/**
 * Boots the in-process scheduler once per Node runtime. It picks up scheduled
 * emails and broadcasts, and is skipped during builds and edge runtimes.
 *
 * Production configuration is validated here, before the server accepts
 * traffic: a deployment with no secret or no database fails loudly instead of
 * serving broken pages.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  if (process.env.NEXT_PHASE === 'phase-production-build') return

  const { assertEnv } = await import('./lib/env')
  assertEnv()

  if (process.env.MAILYARD_DISABLE_SCHEDULER === 'true') return

  const { startScheduler } = await import('./lib/scheduler')
  startScheduler()
}
