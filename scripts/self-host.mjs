#!/usr/bin/env node
/**
 * One-command self-hosting bootstrap.
 *
 *   npm run self-host
 *
 * It generates the production secrets, asks only for the values that cannot be
 * guessed (public URL, admin email, relay), writes .env.production with 0600
 * permissions (or an owner-only Windows ACL) and starts the Docker Compose
 * stack. No existing env file is
 * overwritten unless --force is passed.
 */
import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { access, chmod, readFile, writeFile } from 'node:fs/promises'
import { createInterface } from 'node:readline/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const templatePath = path.join(root, '.env.production.example')
const envPath = process.env.SELF_HOST_ENV_FILE
  ? path.resolve(root, process.env.SELF_HOST_ENV_FILE)
  : path.join(root, '.env.production')
const force = process.argv.includes('--force')
const noUp = process.argv.includes('--no-up') || process.env.SELF_HOST_NO_UP === '1'

function secret(bytes) {
  return randomBytes(bytes).toString('hex')
}

/** Windows ignores POSIX modes; use an explicit owner-only ACL instead. */
function restrictWindowsAcl(filePath) {
  if (process.platform !== 'win32') return true
  const user = process.env.USERDOMAIN
    ? `${process.env.USERDOMAIN}\\${process.env.USERNAME}`
    : process.env.USERNAME
  if (!user) return false
  const result = spawnSync(
    'icacls',
    [filePath, '/inheritance:r', '/grant:r', `${user}:(R,W)`],
    { stdio: 'ignore', windowsHide: true },
  )
  return !result.error && result.status === 0
}

function encodeEnv(value) {
  const text = String(value)
  // Keep simple values readable; quote anything that dotenv/Compose could
  // otherwise split, comment out or expand.
  return /^[A-Za-z0-9_./:@+=-]*$/.test(text) ? text : JSON.stringify(text)
}

function setValue(source, key, value) {
  const line = new RegExp(`^${key}=.*$`, 'm')
  if (!line.test(source)) {
    throw new Error(`The production template is missing ${key}.`)
  }
  return source.replace(line, () => `${key}=${encodeEnv(value)}`)
}

async function askHidden(question) {
  if (!process.stdin.isTTY) return ''
  const stdin = process.stdin
  const wasRaw = stdin.isRaw
  process.stdout.write(question)
  stdin.setRawMode(true)
  stdin.resume()

  return new Promise((resolve) => {
    let value = ''
    const finish = (result) => {
      stdin.off('data', onData)
      stdin.setRawMode(Boolean(wasRaw))
      process.stdout.write('\n')
      resolve(result)
    }
    const onData = (chunk) => {
      const text = chunk.toString('utf8')
      for (const character of text) {
        if (character === '\r' || character === '\n') {
          finish(value)
          return
        }
        if (character === '\u0003') {
          finish('')
          process.exit(130)
        }
        if (character === '\u007f' || character === '\b') {
          value = value.slice(0, -1)
          continue
        }
        value += character
      }
    }
    stdin.on('data', onData)
  })
}

async function main() {
  try {
    await access(envPath)
    if (!force) {
      console.error(
        `\n${path.relative(root, envPath)} already exists. Edit it directly, or rerun with --force to replace it.\n`,
      )
      process.exitCode = 1
      return
    }
  } catch {
    // Expected: no env file yet.
  }

  const interactive = process.stdin.isTTY && !process.env.SELF_HOST_NONINTERACTIVE
  let rl = interactive
    ? createInterface({ input: process.stdin, output: process.stdout })
    : null
  const ask = async (question, fallback) => {
    if (!rl) return fallback
    const answer = (await rl.question(`${question} [${fallback}]: `)).trim()
    return answer || fallback
  }

  const publicUrl = process.env.SELF_HOST_URL || (await ask('Public URL', 'https://mail.example.com'))
  const adminEmail =
    process.env.SELF_HOST_ADMIN_EMAIL || (await ask('First admin email', 'admin@example.com'))
  const smtpHost = process.env.SELF_HOST_SMTP_HOST || (await ask('SMTP relay host (blank to configure later)', ''))
  const smtpPort = process.env.SELF_HOST_SMTP_PORT || (await ask('SMTP relay port', '587'))
  const smtpUser =
    process.env.SELF_HOST_SMTP_USER ||
    (await ask('SMTP username (blank for an open relay)', ''))
  let smtpPass = process.env.SELF_HOST_SMTP_PASS || ''
  if (!smtpPass && interactive) {
    // Close readline so it cannot consume the raw keystrokes, then reopen for
    // the remaining questions.
    rl?.close()
    smtpPass = await askHidden('SMTP password (hidden, blank for an open relay): ')
    rl = createInterface({ input: process.stdin, output: process.stdout })
  }
  const smtpSecure =
    process.env.SELF_HOST_SMTP_SECURE || (smtpPort === '465' ? 'true' : 'false')
  const fromEmail =
    process.env.SELF_HOST_FROM_EMAIL || (await ask('Default from address', adminEmail))
  const fromName = process.env.SELF_HOST_FROM_NAME || (await ask('Default from name', 'Mailyard'))
  rl?.close()

  if (!/^https?:\/\/[^/\s]+$/.test(publicUrl)) {
    throw new Error('Public URL must be an origin such as https://mail.example.com (no trailing slash).')
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adminEmail)) {
    throw new Error('The first admin email is not a valid address.')
  }

  const adminPassword = secret(12)
  let env = await readFile(templatePath, 'utf8')
  env = setValue(env, 'APP_URL', publicUrl)
  env = setValue(env, 'PAYLOAD_SECRET', secret(32))
  env = setValue(env, 'MONGO_PASSWORD', secret(24))
  env = setValue(env, 'SEED_ADMIN_EMAIL', adminEmail)
  env = setValue(env, 'SEED_ADMIN_PASSWORD', adminPassword)
  env = setValue(env, 'SMTP_HOST', smtpHost)
  env = setValue(env, 'SMTP_PORT', smtpPort)
  env = setValue(env, 'SMTP_SECURE', smtpSecure)
  env = setValue(env, 'SMTP_USER', smtpUser)
  env = setValue(env, 'SMTP_PASS', smtpPass)
  env = setValue(env, 'SMTP_FROM_EMAIL', fromEmail)
  env = setValue(env, 'SMTP_FROM_NAME', fromName)

  await writeFile(envPath, env, { encoding: 'utf8', mode: 0o600 })
  await chmod(envPath, 0o600).catch(() => undefined)
  if (!restrictWindowsAcl(envPath)) {
    console.warn('\nCould not restrict the Windows ACL on the env file. Apply owner-only permissions manually.\n')
  }

  console.log(`\nWrote ${path.relative(root, envPath)}.`)
  console.log(`First admin: ${adminEmail}`)
  console.log(`First admin password (shown once, save it now): ${adminPassword}\n`)

  if (noUp) {
    const prefix = process.env.SELF_HOST_ENV_FILE
      ? `APP_ENV_FILE=${path.relative(root, envPath)} `
      : ''
    console.log(
      `Start it with: ${prefix}docker compose --env-file ${path.relative(root, envPath)} up -d --build\n`,
    )
    return
  }

  const dockerCheck = spawnSync('docker', ['compose', 'version'], { stdio: 'ignore' })
  if (dockerCheck.error || dockerCheck.status !== 0) {
    console.error('\nDocker Compose v2 is required. Start Docker Desktop and rerun.\n')
    process.exitCode = 1
    return
  }

  const docker = spawnSync(
    'docker',
    ['compose', '--env-file', path.relative(root, envPath), 'up', '-d', '--build'],
    {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, APP_ENV_FILE: path.relative(root, envPath) },
    },
  )
  if (docker.error) {
    console.error('\nCould not run Docker. Is Docker Desktop installed and running?\n')
    process.exitCode = 1
    return
  }
  if (docker.status !== 0) {
    process.exitCode = docker.status ?? 1
    return
  }

  const port = process.env.APP_PORT || '3000'
  const health = `http://127.0.0.1:${port}/api/health`
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(health)
      if (response.ok) {
        console.log(`\nMailyard is healthy at ${health}`)
        console.log(`Admin: ${publicUrl}/admin\n`)
        return
      }
    } catch {
      // Container is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 2000))
  }

  console.error(`\nThe stack started but ${health} did not answer. Check: docker compose logs app\n`)
  process.exitCode = 1
}

const [nodeMajor, nodeMinor, nodePatch] = process.versions.node.split('.').map(Number)
const nodeIsSupported =
  nodeMajor > 24 ||
  (nodeMajor === 24 &&
    (nodeMinor > 22 || (nodeMinor === 22 && nodePatch >= 3)))

if (!nodeIsSupported) {
  console.error(
    `\nNode 24.22.3 or newer is required (current: ${process.versions.node}). ` +
      'See .node-version.\n',
  )
  process.exitCode = 1
} else {
  main().catch((error) => {
    console.error(`\nSelf-host setup failed: ${error instanceof Error ? error.message : error}\n`)
    process.exitCode = 1
  })
}
