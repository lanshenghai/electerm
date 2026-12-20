/**
 * reconnect behaviour after a disconnect, MobaXterm/WindTerm style:
 *
 * 1. a connect failure (the bookmark-tab ETIMEDOUT case) keeps a compact
 *    one-line error handle: the edit-bookmark button sits on the title
 *    line instead of a second description line, which is what made antd
 *    grow the heading-sized icon and the banner layout that covered the pane
 * 2. a pure disconnect keeps the history under the corner marker, and
 *    reconnecting (Enter on the stopped tab) replays the old screen into
 *    the new session even with restoreTerminalSessionOnReload off - the
 *    app's own reconnect must not destroy what the user can still see
 */

const { _electron: electron, test, expect } = require('@playwright/test')
const { Server, utils } = require('@electerm/ssh2')
const { once } = require('node:events')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { isolatedAppOptions } = require('./common/isolated-app-options')

// In-process SSH server: every shell writes a numbered banner (the first
// one also writes content unique to the old session) and echoes input.
// Screens are read through window.refs (0104 pattern): under the WebGL
// renderer .xterm-rows is not painted, so the buffer is the only proof.
function startServer () {
  const connections = []
  let shells = 0
  const server = new Server({
    hostKeys: [utils.generateKeyPairSync('ed25519').private]
  }, client => {
    client.on('error', () => {})
    client.on('authentication', ctx => ctx.accept())
    client.on('ready', () => client.on('session', accept => {
      const session = accept()
      session.on('pty', accept => accept?.())
      session.on('shell', accept => {
        const channel = accept()
        const n = ++shells
        const connection = { client, input: '' }
        connections.push(connection)
        channel.write(`MARKER-${n}\r\n`)
        if (n === 1) channel.write('OLD-SESSION-CONTENT\r\n')
        channel.on('data', bytes => channel.write(bytes))
      })
    }))
  })
  server.listen(0, '127.0.0.1')
  return once(server, 'listening').then(() => ({
    server,
    connections,
    port: server.address().port
  }))
}

const screen = (page, id) => page.evaluate(id => {
  const buffer = window.refs.get('term-' + id)?.term?.buffer.active
  if (!buffer) return ''
  return Array.from({ length: buffer.length }, (_, i) => buffer.getLine(i)?.translateToString(true)).join('\n')
}, id)

test('connect failure keeps a compact one-line error handle', async () => {
  test.setTimeout(90000)
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'electerm-err-handle-'))
  const { server, connections, port } = await startServer()
  // Fail the connect before any host-key exchange, so no trust prompt appears
  await new Promise(resolve => server.close(resolve))
  const app = await electron.launch(isolatedAppOptions(root))
  try {
    const page = await app.firstWindow()
    await page.waitForFunction(() => window.store?.configLoaded)
    await page.waitForFunction(() => window.store.tabs.length && window.store.activeTabId)
    await page.evaluate(port => {
      window.store.setConfig({ autoReconnectTerminal: false })
      // srcId marks the tab as bookmark-origin, which is what makes the
      // handle show the edit-bookmark button: the widest reported variant
      window.store.addTab({ type: 'ssh', host: '127.0.0.1', port, username: 'tester', password: 'test', enableSftp: false, srcId: 'bm-repro-1' })
    }, port)
    const handle = page.locator('.terminal-error-handle')
    await expect(handle).toBeVisible({ timeout: 20000 })
    // 0101 locates the message through .ant-alert-title - that must survive
    await expect(handle.locator('.ant-alert-title')).toContainText('127.0.0.1')
    // The edit-bookmark button belongs on the title line: antd only grows a
    // heading-sized icon and a second line when `description` is set, which
    // is what turned the marker into a banner covering the pane
    await expect(handle.locator('.ant-alert-description')).toHaveCount(0)
    await expect(handle.locator('.ant-alert-title').getByRole('button')).toHaveCount(1)
    // The × glyph itself (svg, 1em square): 24px in the description
    // layout, 14px once the handle is compact. The wrapping span's rect
    // also picks up the line box, so measure the glyph directly.
    const iconSize = await handle
      .locator('.ant-alert-icon svg')
      .evaluate(el => el.getBoundingClientRect().height)
    expect(iconSize).toBeLessThanOrEqual(16)
    const box = await handle.boundingBox()
    expect(box.height).toBeLessThanOrEqual(40)
  } finally {
    await app.close()
    for (const { client } of connections) client.end()
    await new Promise(resolve => server.close(resolve))
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('disconnect keeps history and Enter reconnect replays it into the new session', async () => {
  test.setTimeout(90000)
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'electerm-reconnect-'))
  const { server, connections, port } = await startServer()
  const app = await electron.launch(isolatedAppOptions(root))
  try {
    const page = await app.firstWindow()
    await page.waitForFunction(() => window.store?.configLoaded)
    await page.waitForFunction(() => window.store.tabs.length && window.store.activeTabId)
    await page.evaluate(port => {
      // The reported setup: history restore on reload off and auto-reconnect
      // off - the app's own reconnect must still keep the visible history
      window.store.setConfig({ autoReconnectTerminal: false, restoreTerminalSessionOnReload: false })
      window.store.addTab({ type: 'ssh', host: '127.0.0.1', port, username: 'tester', password: 'test', enableSftp: false })
    }, port)
    await page.getByRole('button', { name: 'Trust and Save' }).click({ timeout: 15000 })
    const tabId = await page.evaluate(() => window.store.activeTabId)
    await expect.poll(() => screen(page, tabId), { timeout: 20000 }).toContain('MARKER-1')
    await expect.poll(() => screen(page, tabId)).toContain('OLD-SESSION-CONTENT')

    // A pure disconnect: corner marker, history intact, no error banner
    connections[0].client.end()
    const pane = page.locator('.term-wrap:not(.terminal-not-active)')
    const stopped = pane.locator('.terminal-session-stopped')
    await expect(stopped).toBeVisible({ timeout: 15000 })
    await expect(page.locator('.terminal-error-handle')).toHaveCount(0)
    expect(await screen(page, tabId)).toContain('OLD-SESSION-CONTENT')

    // Enter on the stopped tab reconnects (the server is still listening);
    // the new shell writes MARKER-2 and the old screen must be replayed
    // into it. With the setting off this is exactly what got lost before.
    await page.keyboard.press('Enter')
    await expect.poll(() => connections.length, { timeout: 10000 }).toBe(2)
    const tabId2 = await page.evaluate(() => window.store.activeTabId)
    expect(tabId2).not.toBe(tabId)
    await expect(stopped).toHaveCount(0)
    await expect.poll(() => screen(page, tabId2), { timeout: 20000 }).toContain('MARKER-2')
    expect(await screen(page, tabId2)).toContain('OLD-SESSION-CONTENT')
    expect(await screen(page, tabId2)).toContain('MARKER-1')
  } finally {
    await app.close()
    for (const { client } of connections) client.end()
    await new Promise(resolve => server.close(resolve))
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('startup restore appends a new SSH session below the saved terminal output', async () => {
  test.setTimeout(90000)
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'electerm-startup-history-'))
  const { server, connections, port } = await startServer()
  const options = isolatedAppOptions(root)
  options.args[0] = path.resolve(__dirname, 'common/titlebar-app.js')
  let app = await electron.launch(options)
  try {
    const page = await app.firstWindow()
    await page.waitForFunction(() => window.store?.configLoaded && window.store.activeTabId)
    await page.evaluate(port => {
      const store = window.store
      store.setConfig({ restoreSessionOnStart: true, restoreTerminalSessionOnReload: false, confirmBeforeExit: false })
      store.addItem({
        id: 'startup-history-test',
        title: 'Startup history test',
        type: 'ssh',
        host: '127.0.0.1',
        port,
        username: 'tester',
        password: 'test',
        enableSftp: false
      }, 'bookmarks')
      store.onSelectBookmark('startup-history-test')
    }, port)
    await page.getByRole('button', { name: 'Trust and Save' }).click({ timeout: 15000 })
    const oldId = await page.evaluate(() => window.store.activeTabId)
    await expect.poll(() => screen(page, oldId), { timeout: 20000 }).toContain('OLD-SESSION-CONTENT')
    await app.close()
    app = await electron.launch(options)
    const reopened = await app.firstWindow()
    await reopened.waitForFunction(() => window.store?.tabs.some(tab => tab.srcId === 'startup-history-test'))
    const newId = await reopened.evaluate(() => window.store.tabs.find(tab => tab.srcId === 'startup-history-test').id)
    expect(newId).not.toBe(oldId)
    await expect.poll(() => screen(reopened, newId), { timeout: 20000 }).toMatch(/OLD-SESSION-CONTENT[\s\S]*MARKER-2/)
  } finally {
    await app.close()
    for (const { client } of connections) client.end()
    await new Promise(resolve => server.close(resolve))
    fs.rmSync(root, { recursive: true, force: true })
  }
})
