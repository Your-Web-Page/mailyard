#!/usr/bin/env node
/**
 * A tiny SMTP capture server for local development.
 *
 *   npm run smtp:dev
 *
 * Speaks just enough ESMTP for nodemailer: EHLO/HELO, MAIL FROM, RCPT TO,
 * DATA, RSET, NOOP, AUTH (always accepted) and QUIT. Every accepted message is
 * printed and written to .tmp/mail as a .eml file, so you can inspect exactly
 * what left the app without needing an email account.
 */
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const PORT = Number(process.env.SMTP_CAPTURE_PORT || 1025)
const HOST = process.env.SMTP_CAPTURE_HOST || '127.0.0.1'
const OUT_DIR = path.join(process.cwd(), '.tmp', 'mail')

fs.mkdirSync(OUT_DIR, { recursive: true })

function summarize(raw) {
  const headerBlock = raw.split(/\r?\n\r?\n/)[0] || ''
  const get = (name) => {
    const match = new RegExp(`^${name}:\\s*(.+)$`, 'im').exec(headerBlock)
    return match ? match[1].trim() : ''
  }
  return {
    from: get('From'),
    to: get('To'),
    subject: get('Subject'),
    messageId: get('Message-ID'),
    contentType: get('Content-Type'),
  }
}

let messageCount = 0

const server = net.createServer((socket) => {
  socket.setEncoding('utf8')
  socket.write('220 mailyard.capture ESMTP ready\r\n')

  let buffer = ''
  let inData = false
  let data = ''
  let envelope = { from: '', to: [] }

  const reset = () => {
    inData = false
    data = ''
    envelope = { from: '', to: [] }
  }

  socket.on('data', (chunk) => {
    buffer += chunk
    let newlineIndex = buffer.indexOf('\r\n')

    while (newlineIndex !== -1) {
      const line = buffer.slice(0, newlineIndex)
      buffer = buffer.slice(newlineIndex + 2)

      if (inData) {
        if (line === '.') {
          inData = false
          messageCount += 1
          const id = randomUUID()
          const summary = summarize(data)
          const file = path.join(OUT_DIR, `${Date.now()}-${id.slice(0, 8)}.eml`)
          fs.writeFileSync(file, data)

          console.log(
            `\n────────────────────────────────────────────────────────────\n` +
              `  #${messageCount} accepted  ${new Date().toISOString()}\n` +
              `  envelope : ${envelope.from} → ${envelope.to.join(', ')}\n` +
              `  from     : ${summary.from}\n` +
              `  to       : ${summary.to}\n` +
              `  subject  : ${summary.subject}\n` +
              `  size     : ${Buffer.byteLength(data)} bytes\n` +
              `  saved    : ${path.relative(process.cwd(), file)}\n` +
              `────────────────────────────────────────────────────────────`,
          )

          data = ''
          envelope = { from: '', to: [] }
          socket.write(`250 2.0.0 Ok: queued as ${id}\r\n`)
        } else {
          data += `${line.startsWith('..') ? line.slice(1) : line}\r\n`
        }
        newlineIndex = buffer.indexOf('\r\n')
        continue
      }

      const [verbRaw, ...rest] = line.split(' ')
      const verb = verbRaw.toUpperCase()
      const arg = rest.join(' ')

      switch (verb) {
        case 'EHLO':
          socket.write('250-mailyard.capture\r\n250-SIZE 52428800\r\n250-8BITMIME\r\n250 HELP\r\n')
          break
        case 'HELO':
          socket.write('250 mailyard.capture\r\n')
          break
        case 'AUTH':
          socket.write('235 2.7.0 Authentication successful\r\n')
          break
        case 'MAIL':
          envelope.from = arg.replace(/^FROM:\s*/i, '').replace(/[<>]/g, '').split(' ')[0]
          socket.write('250 2.1.0 Ok\r\n')
          break
        case 'RCPT':
          envelope.to.push(arg.replace(/^TO:\s*/i, '').replace(/[<>]/g, '').split(' ')[0])
          socket.write('250 2.1.5 Ok\r\n')
          break
        case 'DATA':
          inData = true
          data = ''
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n')
          break
        case 'RSET':
          reset()
          socket.write('250 Ok\r\n')
          break
        case 'NOOP':
          socket.write('250 Ok\r\n')
          break
        case 'VRFY':
          socket.write('252 Cannot verify user\r\n')
          break
        case 'QUIT':
          socket.write('221 Bye\r\n')
          socket.end()
          break
        default:
          socket.write('250 Ok\r\n')
      }

      newlineIndex = buffer.indexOf('\r\n')
    }
  })

  socket.on('error', () => undefined)
})

server.listen(PORT, HOST, () => {
  console.log(`\n  Mailyard SMTP capture listening on ${HOST}:${PORT}`)
  console.log(`  Messages are written to ${path.relative(process.cwd(), OUT_DIR)}/\n`)
})

const shutdown = () => {
  console.log('\n  SMTP capture stopped.')
  server.close(() => process.exit(0))
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
