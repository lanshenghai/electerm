#!/usr/bin/env node
/**
 * One command for the whole dev loop: the vite dev server (same as
 * `npm start`) plus Electron in development mode (same as `npm run app`).
 *
 * In dev, Electron loads http://127.0.0.1:5570 right away and shows an
 * error page with no retry when nothing is listening (see
 * src/app/lib/create-window.js), so the server is started first and the
 * port is waited on before Electron is launched. If a dev server is
 * already listening — e.g. `npm start` in another terminal — Electron is
 * started against it instead.
 *
 * When either side exits, or the script gets Ctrl+C, the other is torn
 * down too, so no orphan dev server or Electron process is left behind.
 */
const { spawn } = require('node:child_process')
const net = require('node:net')
const path = require('node:path')

const cwd = path.resolve(__dirname, '../../..')
const viteDir = path.join(cwd, 'src/build/vite')
const host = process.env.DEV_HOST || '127.0.0.1'
// dev-server.js reads DEV_PORT, create-window.js reads devPort; honor both
const devPort = Number(process.env.DEV_PORT || process.env.devPort || 5570)
const url = `http://${host}:${devPort}`
const STARTUP_TIMEOUT_MS = 120 * 1000

let server = null
let electron = null
let shuttingDown = false

function childAlive (child) {
  return !!child && child.exitCode === null && child.signalCode === null
}

function killChild (child) {
  if (!childAlive(child)) return
  if (process.platform === 'win32') {
    // electron's cli.js wrapper does not reap its GPU/renderer children
    // when the wrapper is killed; taskkill /T takes the whole tree with it.
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  } else {
    child.kill('SIGTERM')
  }
}

function shutdown (code = 0) {
  if (shuttingDown) return
  shuttingDown = true
  process.exitCode = code
  killChild(electron)
  killChild(server)
  // Force the process out shortly after, in case a child refuses to die;
  // unref'd so a clean exit does not wait on the timer.
  setTimeout(() => process.exit(code), 3000).unref()
}

function probePort () {
  return new Promise(resolve => {
    const socket = net.connect({ port: devPort, host })
    const finish = open => {
      socket.destroy()
      resolve(open)
    }
    socket.setTimeout(2000, () => finish(false))
    socket.once('connect', () => finish(true))
    socket.once('error', () => finish(false))
  })
}

async function waitForPort () {
  const started = Date.now()
  while (Date.now() - started < STARTUP_TIMEOUT_MS) {
    if (shuttingDown) return false
    if (await probePort()) return true
    await new Promise(resolve => setTimeout(resolve, 300))
  }
  return false
}

function startServer () {
  server = spawn(process.execPath, ['dev-server.js'], {
    cwd: viteDir,
    env: { ...process.env, DEV_PORT: String(devPort) },
    stdio: 'inherit'
  })
  server.once('exit', (code, signal) => {
    if (shuttingDown) return
    const how = code === null ? `signal ${signal}` : `code ${code}`
    console.error(`[dev] dev server exited unexpectedly (${how})`)
    shutdown(code || 1)
  })
}

function startElectron () {
  // Same command as `npm run app` (src/build/bin/app.js), minus the npm and
  // cross-env layers; NODE_ENV goes through env instead.
  electron = spawn(
    process.execPath,
    [
      path.join(cwd, 'node_modules/electron/cli.js'),
      '--remote-debugging-port=9222',
      '-r',
      'dotenv/config',
      'src/app/app'
    ],
    {
      cwd,
      stdio: 'inherit',
      env: { ...process.env, NODE_ENV: 'development', devPort: String(devPort) }
    }
  )
  electron.once('exit', (code, signal) => {
    if (shuttingDown) return
    const how = code === null ? `signal ${signal}` : `code ${code}`
    console.log(`[dev] electron exited (${how})`)
    shutdown(code || 0)
  })
}

async function main () {
  if (await probePort()) {
    console.log(`[dev] a dev server is already listening on ${url}; starting electron only`)
    startElectron()
    return
  }
  console.log(`[dev] starting dev server at ${url} ...`)
  startServer()
  if (!(await waitForPort())) {
    if (!shuttingDown) {
      console.error(`[dev] dev server did not come up on ${url} within ${STARTUP_TIMEOUT_MS / 1000}s`)
      shutdown(1)
    }
    return
  }
  console.log('[dev] dev server is ready, starting electron ...')
  startElectron()
}

process.once('SIGINT', () => shutdown(0))
process.once('SIGTERM', () => shutdown(0))

main().catch(err => {
  console.error('[dev] failed to start:', err)
  shutdown(1)
})
