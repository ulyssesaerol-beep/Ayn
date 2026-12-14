// Ayn USB bridge. Runs on the laptop the console is plugged into.
//
//   ESP32 button  --USB-->  this program  --HTTPS-->  Ayn server  -->  Telegram
//   ESP32 ring    <--USB--  this program  <--HTTPS--  Ayn server
//
// The ESP32 needs no Wi-Fi. The laptop already has a working connection for the
// dashboard, so the press goes out over that. Needs the USB firmware in
// firmware/ayn-console-usb on the ESP32, and the Arduino Serial Monitor closed.
//
//   npm install
//   npm start                  finds the ESP32 by itself
//   npm start -- --port COM4   or name the port
//
// The server address and device token come from, in this order: the AYN_URL and
// AYN_DEVICE_TOKEN environment variables, firmware/ayn-console/secrets.h, and
// .env.local in the project root. The token is never printed.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SerialPort, ReadlineParser } from 'serialport'

const POLL_MS = 1000          // how often to ask the server for the light
const STALE_MS = 15000        // no good answer for this long: tell the ring "offline"
const QUEUE_MS = 60000        // keep trying to send a press for this long
const RETRY_MS = 2000         // gap between tries
const here = path.dirname(fileURLToPath(import.meta.url))

const log = (msg) => console.log(`${new Date().toLocaleTimeString('en-GB')}  ${msg}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const argValue = (name) => {
  const i = process.argv.indexOf(name)
  return i >= 0 ? process.argv[i + 1] : undefined
}

// ---- Settings --------------------------------------------------------------

function readConfig() {
  let url = process.env.AYN_URL
  let token = process.env.AYN_DEVICE_TOKEN
  const read = (...parts) => {
    try {
      return fs.readFileSync(path.join(here, '..', ...parts), 'utf8')
    } catch {
      return ''
    }
  }
  if (!url || !token) {
    const h = read('firmware', 'ayn-console', 'secrets.h')
    url ||= h.match(/#define\s+AYN_URL\s+"([^"]+)"/)?.[1]
    token ||= h.match(/#define\s+DEVICE_TOKEN\s+"([^"]+)"/)?.[1]
  }
  if (!token) {
    const e = read('.env.local')
    token ||= e.match(/^AYN_DEVICE_TOKEN=(.+)$/m)?.[1]?.trim().replace(/^["']|["']$/g, '')
  }
  return { url: (url || 'https://ayn-pi.vercel.app').replace(/\/+$/, ''), token }
}

const cfg = readConfig()
if (!cfg.token || cfg.token.startsWith('paste-the')) {
  console.error('No device token found. Set AYN_DEVICE_TOKEN, or fill in DEVICE_TOKEN in firmware/ayn-console/secrets.h.')
  process.exit(1)
}
const auth = { Authorization: `Bearer ${cfg.token}` }

// ---- USB -------------------------------------------------------------------

let port = null

function send(line) {
  if (port?.isOpen) port.write(line + '\n')
}

async function findPort() {
  const named = argValue('--port') || process.env.AYN_PORT
  if (named) return named
  const ports = await SerialPort.list()
  const text = (p) => `${p.manufacturer || ''} ${p.friendlyName || ''} ${p.pnpId || ''}`
  const hit =
    ports.find((p) => /^1a86$/i.test(p.vendorId || '')) || // CH340, the chip on the ESP32 boards
    ports.find((p) => /ch340|cp210|silicon labs|usb serial/i.test(text(p)))
  return hit?.path
}

let connecting = false

async function connect() {
  if (connecting) return
  connecting = true
  try {
    const portPath = await findPort()
    if (!portPath) {
      log('No ESP32 found on USB. Plug it in (retrying).')
      return retry()
    }
    const p = new SerialPort({ path: portPath, baudRate: 115200, autoOpen: false })
    p.on('error', (e) => log(`serial error: ${e.message}`))
    p.on('close', () => {
      if (port === p) {
        log('USB closed. Retrying.')
        port = null
        retry()
      }
    })
    p.pipe(new ReadlineParser({ delimiter: '\n' })).on('data', onLine)
    p.open((err) => {
      if (err) {
        log(`Cannot open ${portPath}: ${err.message}. Close the Arduino Serial Monitor and try again.`)
        retry()
        return
      }
      port = p
      log(`Connected to the console on ${portPath}.`)
      lastLine = ''
      poll()
    })
  } finally {
    connecting = false
  }
}

let retryTimer = null
function retry() {
  clearTimeout(retryTimer)
  retryTimer = setTimeout(connect, 2000)
}

function onLine(raw) {
  const line = raw.trim()
  if (!line) return
  if (line === 'PRESS') {
    log('Button pressed.')
    handlePress()
  } else if (line.startsWith('READY') || line.startsWith('INFO')) {
    log(`console: ${line}`)
  }
}

// ---- The light -------------------------------------------------------------

let polling = false
let lastGood = 0
let lastLine = ''
let seen = { id: '', acked: false }
let tokenWarned = false

async function poll() {
  if (polling) return
  polling = true
  try {
    const res = await fetch(`${cfg.url}/api/device`, { headers: auth, signal: AbortSignal.timeout(8000) })
    if (res.status === 401 || res.status === 403) {
      if (!tokenWarned) log('The server refused the device token (wrong AYN_DEVICE_TOKEN?).')
      tokenWarned = true
      throw new Error(`HTTP ${res.status}`)
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const d = await res.json()
    lastGood = Date.now()
    tokenWarned = false

    const c = d.status === 'critical' ? 'r' : d.status === 'watch' ? 'a' : d.status === 'healthy' ? 'g' : 'u'
    const disp = d.dispatch
    const stage = disp ? Number(disp.stage) || 0 : 0
    const waiting = disp && !disp.acked ? 1 : 0

    // A page we saw waiting has been acknowledged: ten green blinks.
    if (disp && disp.id === seen.id && disp.acked && !seen.acked) {
      log(`Acknowledged by ${disp.by || 'the crew'}.`)
      send('E ack')
    }
    seen = disp ? { id: disp.id, acked: Boolean(disp.acked) } : { id: '', acked: false }

    const line = `S ${c} ${stage} ${waiting}`
    if (line !== lastLine) log(`Light: ${d.status} (hour ${d.hour})`)
    lastLine = line
    send(line)
  } catch (e) {
    if (Date.now() - lastGood > STALE_MS) {
      if (lastLine !== 'S x 0 0') log(`No answer from the server: ${e.cause?.code ?? e.message}`)
      lastLine = 'S x 0 0'
      send(lastLine)
    } else if (lastLine) {
      send(lastLine) // a short blip: keep showing the last light
    }
  } finally {
    polling = false
  }
}

// ---- The button ------------------------------------------------------------

let pressId = 0

async function handlePress() {
  const id = ++pressId // a newer press replaces an older one that is still retrying
  const started = Date.now()
  const took = () => `${((Date.now() - started) / 1000).toFixed(1)} s`
  let told = false
  for (let attempt = 1; id === pressId && Date.now() - started < QUEUE_MS; attempt++) {
    try {
      const res = await fetch(`${cfg.url}/api/device/notify`, {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: '{}',
        signal: AbortSignal.timeout(15000),
      })
      const body = await res.json().catch(() => ({}))
      if (id !== pressId) return
      if (res.ok) {
        if (body.result === 'cooldown') {
          log(`Already paged a moment ago (${took()}).`)
          send('E cooldown')
        } else {
          log(`Crew paged for ${body.train} (${took()}).`)
          send('E sent')
          setTimeout(poll, 300) // pick up the new page straight away
        }
        return
      }
      log(`The server refused the page: ${res.status} ${body.error ?? ''}`)
      if (res.status < 500) {
        send('E error') // trying again will not help
        return
      }
    } catch (e) {
      log(`Page not sent (attempt ${attempt}): ${e.cause?.code ?? e.message}`)
    }
    if (!told) {
      send('E error')
      process.stdout.write('\x07')
      told = true
    }
    await sleep(RETRY_MS)
  }
  if (id === pressId) log('Gave up: the press is older than a minute.')
}

// ---- Keep the page route warm ----------------------------------------------
// A serverless route that has sat idle takes extra seconds to start. A GET on
// the notify route answers 405 without paging anyone, but it keeps the route
// ready for the next press.

async function warm() {
  try {
    await fetch(`${cfg.url}/api/device/notify`, { headers: auth, signal: AbortSignal.timeout(8000) })
  } catch {}
}

// ---- Go --------------------------------------------------------------------

log(`Ayn bridge. Server: ${cfg.url}`)
log('Close the Arduino Serial Monitor if it is open. Press the console button to page the crew.')
connect()
setInterval(poll, POLL_MS)
warm()
setInterval(warm, 25000)
