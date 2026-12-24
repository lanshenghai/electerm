/**
 * Terminal command-history test
 *
 * Verifies:
 *  1. Running a command in a local terminal adds it to cmd history.
 *  2. Clicking the history item re-runs the command.
 *  3. Deleting a history item (item action menu -> Delete) removes it from the list.
 *  4. History persists across app restarts.
 *  5. The item action menu can create a quick command from the item and run the
 *     item in several terminals at once.
 *  6. The left sidebar panel shows the complete per-execution history (no
 *     merging: one row per run), scopes it by session (per terminal tab),
 *     copies without touching the terminal and fills commands into the
 *     terminal without running them.
 */

const { _electron: electron } = require('@playwright/test')
const { test: it } = require('@playwright/test')
const { describe } = it
it.setTimeout(10000000)

const delay = require('./common/wait')
const log = require('./common/log')
const appOptions = require('./common/app-options')
const extendClient = require('./common/client-extend')
const { expect } = require('./common/expect')
const { closeApp } = require('./common/common')
const { getTerminalContent } = require('./common/basic-terminal-test')
const e = require('./common/lang')
const { seedIsolatedData } = require('./common/isolated-data')

// ─── helpers ──────────────────────────────────────────────────────────────────

/** Open the command-history popover in the footer.
 *  Closes any currently-open popover first so we get a clean open. */
async function openHistoryPopover (client) {
  // The history panel has two homes — the footer popover and the right side
  // panel — and the choice is a persisted preference, so a developer who left it
  // docked would otherwise get the right panel here instead of the popover.
  await client.evaluate(() => window.store.setCmdHistoryInRightPanel(false))
  await delay(200)
  // Click outside any popover to ensure it is closed before reopening
  await client.click('.session-current .term-wrap')
  await delay(400)
  await client.click('.terminal-footer-history .ant-btn')
  await delay(800)
}

/** Close the popover by clicking outside of it. */
async function closeHistoryPopover (client) {
  await client.click('.session-current .term-wrap')
  await delay(400)
}

/**
 * Return the text of all visible command-history items.
 * The popover must already be open.
 */
async function getHistoryItems (client) {
  const items = await client.locator('.cmd-history-item .cmd-history-item-text')
  const count = await items.count()
  const texts = []
  for (let i = 0; i < count; i++) {
    texts.push(await items.nth(i).innerText())
  }
  return texts
}

/**
 * Hover over the history item whose text includes `term` to reveal its action
 * buttons, then open the item action menu (⋯).
 * The popover must already be open.
 */
async function openItemMenu (client, term) {
  const items = client.locator('.cmd-history-item')
  const count = await items.count()
  for (let i = 0; i < count; i++) {
    const txt = await items.nth(i).locator('.cmd-history-item-text').innerText()
    if (txt.includes(term)) {
      await items.nth(i).hover()
      await delay(400)
      await items.nth(i).locator('.cmd-history-item-more').click()
      await delay(600)
      return
    }
  }
  throw new Error(`History item matching "${term}" not found in popover`)
}

/** Delete a history item through its action menu (⋯ -> Delete). */
async function deleteHistoryItem (client, term) {
  await openItemMenu(client, term)
  await client.click(`.cmd-history-menu-item:has-text("${e('del')}")`)
  await delay(600)
}

/** Return the cmd strings currently in window.store.terminalCommandHistory. */
async function getStoredHistory (client) {
  return client.evaluate(() =>
    window.store.terminalCommandHistory.map(i => i.cmd)
  )
}

/** Return the text of all visible left-sidebar command rows (panel must be open). */
async function getSidebarCmds (client) {
  const spans = client.locator('.cmd-history-sidebar-item .cmd-history-sidebar-cmd')
  const count = await spans.count()
  const texts = []
  for (let i = 0; i < count; i++) {
    texts.push(await spans.nth(i).innerText())
  }
  return texts
}

/**
 * Switch the sidebar scope Segmented control: 0 = current session,
 * 1 = global. Index-based because the option labels are locale-dependent.
 */
async function setSidebarScope (client, index) {
  await client.locator('.cmd-history-sidebar-scope .ant-segmented-item').nth(index).click()
  await delay(500)
}

/** Type a command in the terminal and press Enter. */
async function runInTerminal (client, cmd) {
  await client.click('.session-current .term-wrap')
  await delay(1000)
  await client.keyboard.type(cmd)
  await delay(300)
  await client.keyboard.press('Enter')
  await delay(1500)
}

/**
 * Resolve once the app process has really exited, killing it as a last resort.
 *
 * closeApp() only closes the window gracefully; on Windows the process tree
 * (pty children included) can still be tearing down afterwards. The app's
 * single-instance lock is a named pipe keyed by app name only - global, not
 * per test profile - and it lives until the process dies, so a relaunch that
 * happens while the old instance still lives quits as a "second instance"
 * before it ever creates a window.
 *
 * Pass the ChildProcess grabbed from electronApp.process() BEFORE closing:
 * after close() the ElectronApplication is disconnected and its accessors
 * throw ("Cannot read properties of undefined").
 */
async function waitForAppExit (proc, timeout = 15000) {
  if (!proc) {
    log('021: WARNING: no process handle - cannot wait for the old app to exit')
    return
  }
  if (proc.exitCode !== null || proc.signalCode !== null) {
    log(`021: old app process (pid ${proc.pid}) already exited (code=${proc.exitCode}, signal=${proc.signalCode})`)
    return
  }
  log(`021: old app process (pid ${proc.pid}) still running after close, waiting for exit`)
  const started = Date.now()
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      log('021: old app process did not exit in time, killing it')
      try { proc.kill() } catch { /* already exited */ }
      setTimeout(resolve, 1000)
    }, timeout)
    proc.once('exit', (code, signal) => {
      clearTimeout(timer)
      log(`021: old app process exited after ${Date.now() - started}ms (code=${code}, signal=${signal})`)
      resolve()
    })
  })
}

// ─── test ─────────────────────────────────────────────────────────────────────

describe('cmd-history', function () {
  it('should add, re-run, delete commands and persist across restarts', async function () {
    // ── first session ──────────────────────────────────────────────────────────
    let electronApp = await electron.launch(appOptions)
    let client = await electronApp.firstWindow()
    extendClient(client, electronApp)
    await delay(13000)
    log('021: app launched (session 1)')

    const ts = Date.now()
    // Use simple commands without quotes to avoid shell-escaping issues
    const cmd1 = `echo cmd-history-test-${ts}`
    const cmd2 = `echo cmd-history-persist-${ts}`

    // Clear existing history so our unique commands are easy to find
    await client.evaluate(() => window.store.clearAllCmdHistory())
    await delay(300)

    // ── step 1: run cmd1 in terminal → should appear in history ───────────────
    await runInTerminal(client, cmd1)
    log(`021: ran "${cmd1}" in terminal`)

    // Verify via store (ground truth)
    const stored1 = await getStoredHistory(client)
    log(`021: stored history: ${JSON.stringify(stored1)}`)
    expect(stored1.includes(cmd1)).equal(true)

    // Verify via UI popover
    await openHistoryPopover(client)
    const items1 = await getHistoryItems(client)
    log(`021: history popover items: ${JSON.stringify(items1)}`)
    expect(items1.some(t => t.trim() === cmd1 || t.includes(`cmd-history-test-${ts}`))).equal(true)

    // ── step 2: click the item to re-run the command ──────────────────────────
    const allItems = client.locator('.cmd-history-item')
    const count = await allItems.count()
    let clicked = false
    for (let i = 0; i < count; i++) {
      const txt = await allItems.nth(i).locator('.cmd-history-item-text').innerText()
      if (txt.includes(`cmd-history-test-${ts}`)) {
        await allItems.nth(i).locator('.cmd-history-item-text').click()
        clicked = true
        break
      }
    }
    expect(clicked).equal(true)
    await delay(2000)
    log('021: clicked history item to re-run')

    // History stores one record PER EXECUTION, so the re-run appends a fresh
    // record: cmd1 must now appear exactly twice. Holds in both recording
    // modes — tracking shells record the re-run's 633;E frame (term-init.js),
    // manual shells get the explicit record from runCmdFromHistory.
    const stored2 = await getStoredHistory(client)
    expect(stored2.filter(i => i === cmd1).length).equal(2)

    // ── step 3: delete the item ────────────────────────────────────────────────
    // Reopen popover (clicking the item might or might not have closed it; use
    // the helper which first clicks outside to normalise state)
    await openHistoryPopover(client)
    await deleteHistoryItem(client, `cmd-history-test-${ts}`)
    const storedAfterDel = await getStoredHistory(client)
    log(`021: history after delete: ${JSON.stringify(storedAfterDel)}`)
    expect(storedAfterDel.includes(cmd1)).equal(false)
    await closeHistoryPopover(client)

    // ── step 4: run cmd2 that should persist after restart ────────────────────
    await runInTerminal(client, cmd2)
    await delay(2000) // allow store + db flush
    log(`021: ran "${cmd2}" in terminal`)

    // Grab the process handle BEFORE close(): afterwards the
    // ElectronApplication is disconnected and electronApp.process() throws.
    const oldProc = electronApp.process()
    await closeApp(electronApp, __filename)
    log('021: session 1 closed')

    // ── second session (restart) ───────────────────────────────────────────────
    // The old process must be fully gone before relaunching, or the new
    // instance detects the still-alive single-instance lock and quits before
    // creating a window (see waitForAppExit).
    await waitForAppExit(oldProc)

    // Session 1 destroys the isolation seed. Its client persists the whole
    // config on startup - src/client/store/watch.js autoRun-runs
    // saveUserConfig(store.config) immediately (manate executes the watcher
    // on .start(); later changes are debounced) - and the client store's
    // allowMultiInstance is false by default: the server never feeds the
    // no-encrypt row back into the client store, so the seeded
    // {allowMultiInstance: true} row is overwritten with false mid-session.
    // Without the seed the relaunch runs the single-instance dance and, if
    // any other electerm on the machine holds the global named pipe (keyed
    // by app name only, see src/app/lib/single-instance.js), forwards to it
    // and silently quits before opening a window. Re-seed with the same call
    // the harness makes, so session 2 skips the dance like every other test.
    seedIsolatedData(appOptions.env.DATA_PATH)

    await delay(2000)
    electronApp = await electron.launch(appOptions)
    client = await electronApp.firstWindow()
    extendClient(client, electronApp)
    await delay(13000)
    log('021: app launched (session 2 – restart)')

    // cmd2 must still be in history
    const storedRestart = await getStoredHistory(client)
    log(`021: history after restart: ${JSON.stringify(storedRestart)}`)
    expect(storedRestart.includes(cmd2)).equal(true)

    // cmd1 must NOT be in history (was deleted before restart)
    expect(storedRestart.includes(cmd1)).equal(false)

    await closeApp(electronApp, __filename)
    log('021: all cmd-history tests passed')
  })

  it('should create a quick command and run the item in several terminals from the action menu', async function () {
    const electronApp = await electron.launch(appOptions)
    const client = await electronApp.firstWindow()
    extendClient(client, electronApp)
    await delay(13000)
    log('021: app launched (action menu)')

    const ts = Date.now()
    const cmd = `echo cmd-history-action-${ts}`

    await client.evaluate(() => window.store.clearAllCmdHistory())
    await delay(300)

    // a second terminal so there is something to multi-select
    await client.click('.tabs .tabs-add-btn')
    await delay(500)
    await client.click('.add-menu-wrap .context-item:has-text("New tab")')
    await delay(2500)
    expect(await client.countElem('.tabs .tab')).equal(2)
    // The add panel does not close itself when one of its entries runs (only a
    // click outside does), and it covers part of the terminal area, so it would
    // intercept the click below. Collapse it explicitly, like the other specs.
    await client.click('.tabs .tabs-add-btn')
    await client.locator('.add-menu-wrap').waitFor({ state: 'hidden', timeout: 5000 })

    await runInTerminal(client, cmd)
    expect((await getStoredHistory(client)).includes(cmd)).equal(true)

    // ── action menu -> create quick command ───────────────────────────────────
    await openHistoryPopover(client)
    await openItemMenu(client, cmd)
    await client.click(`.cmd-history-menu-item:has-text("${e('addQuickCommands')}")`)
    await delay(2000)

    // the shared quick command form, prefilled with the history command
    const prefill = await client.evaluate(() => {
      const el = document.querySelector('.ant-modal .qm-input')
      return el ? el.value : ''
    })
    log(`021: quick command form command field: ${JSON.stringify(prefill)}`)
    expect(prefill.trim()).equal(cmd)

    // name comes prefilled too, so saving right away must work
    await client.click('.ant-modal button[type="submit"]')
    await delay(2000)
    const qmCmds = await client.evaluate(() =>
      window.store.quickCommands.map(qm => (qm.commands || []).map(c => c.command).join('\n'))
    )
    log(`021: quick commands: ${JSON.stringify(qmCmds)}`)
    expect(qmCmds.some(c => c.includes(cmd))).equal(true)
    // the form modal closes on save
    expect(await client.countElem('.ant-modal')).equal(0)

    // ── action menu -> run in multiple terminals ──────────────────────────────
    await openHistoryPopover(client)
    await openItemMenu(client, cmd)
    await client.click(`.cmd-history-menu-item:has-text("${e('runInAllTerminals')}")`)
    await delay(2000)
    expect(await client.countElem('.multi-tab-run-cmd')).equal(1)

    await client.click('.ant-modal span.pointer:has-text("All")')
    await delay(500)
    await client.click('.ant-modal-footer .ant-btn-primary')
    await delay(3000)

    // both terminals must have received the command
    const tabCount = await client.countElem('.tabs .tab')
    expect(tabCount).equal(2)
    for (let i = 0; i < tabCount; i++) {
      await client.click('.tabs .tab', i)
      await delay(1200)
      const content = await getTerminalContent(client)
      log(`021: tab ${i} tail: ${JSON.stringify(content.slice(-140))}`)
      expect(content.includes(cmd)).equal(true)
    }

    await closeApp(electronApp, __filename)
    log('021: action menu tests passed')
  })

  it('should scope, attribute, copy and fill commands from the left sidebar panel', async function () {
    const electronApp = await electron.launch(appOptions)
    const client = await electronApp.firstWindow()
    extendClient(client, electronApp)
    await delay(13000)
    log('021: app launched (sidebar)')

    const ts = Date.now()
    const cmd1 = `echo cmd-hist-sess-a-${ts}`
    const cmd2 = `echo cmd-hist-sess-b-${ts}`
    const cmdSame = `echo cmd-hist-both-${ts}`

    await client.evaluate(() => window.store.clearAllCmdHistory())
    await delay(300)

    // a second terminal tab so the two sessions diverge
    await client.click('.tabs .tabs-add-btn')
    await delay(500)
    await client.click('.add-menu-wrap .context-item:has-text("New tab")')
    await delay(2500)
    expect(await client.countElem('.tabs .tab')).equal(2)
    // collapse the add panel like the other specs, otherwise it intercepts clicks
    await client.click('.tabs .tabs-add-btn')
    await client.locator('.add-menu-wrap').waitFor({ state: 'hidden', timeout: 5000 })

    // tab 0 runs cmd1 + cmdSame, tab 1 runs cmd2 + cmdSame
    await client.click('.tabs .tab', 0)
    await delay(1200)
    await runInTerminal(client, cmd1)
    await runInTerminal(client, cmdSame)

    await client.click('.tabs .tab', 1)
    await delay(1200)
    await runInTerminal(client, cmd2)
    await runInTerminal(client, cmdSame)
    await delay(2000) // let the last attribution land

    // ground truth: history stores one record PER EXECUTION, so the
    // same-name command has two records — one per tab it ran in, each
    // carrying exactly that tab's session id.
    const info = await client.evaluate(() =>
      window.store.terminalCommandHistory.map(i => ({
        cmd: i.cmd,
        count: i.count,
        sessions: Object.keys(i.sessions || {})
      }))
    )
    const same = info.filter(i => i.cmd === cmdSame)
    expect(same.length).equal(2)
    for (const rec of same) {
      expect(rec.sessions.length).equal(1)
    }
    // the two records cover the two different tabs, not one tab twice
    const sameTabs = new Set(same.flatMap(i => i.sessions))
    expect(sameTabs.size).equal(2)

    // ── open the left sidebar panel; the default scope is "current session" ──
    await client.click('.cmd-history-sidebar-toggle')
    await delay(800)
    expect(await client.countElem('.cmd-history-sidebar')).equal(1)

    // the active tab is tab 1 → its session shows cmd2 + cmdSame, not cmd1
    let items = await getSidebarCmds(client)
    log(`021: sidebar session scope (tab 1): ${JSON.stringify(items)}`)
    expect(items.some(t => t.includes(cmd2))).equal(true)
    expect(items.some(t => t.includes(cmdSame))).equal(true)
    expect(items.some(t => t.includes(cmd1))).equal(false)

    // ── switching the active tab updates the session scope immediately ───────
    await client.click('.tabs .tab', 0)
    await delay(1200)
    items = await getSidebarCmds(client)
    log(`021: sidebar session scope (tab 0): ${JSON.stringify(items)}`)
    expect(items.some(t => t.includes(cmd1))).equal(true)
    expect(items.some(t => t.includes(cmdSame))).equal(true)
    expect(items.some(t => t.includes(cmd2))).equal(false)

    // ── global scope covers both sessions; the sidebar is the COMPLETE list:
    // no merging, so the same-name command shows once per execution (2 rows) ─
    await setSidebarScope(client, 1)
    items = await getSidebarCmds(client)
    log(`021: sidebar global scope: ${JSON.stringify(items)}`)
    expect(items.some(t => t.includes(cmd1))).equal(true)
    expect(items.some(t => t.includes(cmd2))).equal(true)
    expect(items.filter(t => t.includes(cmdSame)).length).equal(2)

    // ── records without session attribution (legacy shape) show in global only
    const legacyCmd = `echo cmd-hist-legacy-${ts}`
    await client.evaluate(c => { window.store.addCmdHistory(c) }, legacyCmd)
    await delay(500)
    items = await getSidebarCmds(client)
    expect(items.some(t => t.includes(legacyCmd))).equal(true)
    await setSidebarScope(client, 0)
    items = await getSidebarCmds(client)
    expect(items.some(t => t.includes(legacyCmd))).equal(false)
    await setSidebarScope(client, 1)

    // ── copy sends nothing to the terminal and does not trigger the row fill ─
    const beforeCopy = await getTerminalContent(client)
    await client.locator(
      `.cmd-history-sidebar-item:has-text("${cmd1}") .cmd-history-sidebar-copy`
    ).click()
    await delay(800)
    expect(await getTerminalContent(client)).equal(beforeCopy)

    // ── a single click fills the command into the terminal without running it ─
    // Filling only writes the input line — no execution, so no new
    // per-execution record may appear: compare record counts, not `count`.
    const countBefore = await client.evaluate(
      c => window.store.terminalCommandHistory.filter(i => i.cmd === c).length,
      cmd2
    )
    await client.locator(
      `.cmd-history-sidebar-item:has-text("${cmd2}") .cmd-history-sidebar-cmd`
    ).click()
    await delay(1500)
    expect((await getTerminalContent(client)).includes(cmd2)).equal(true)
    await delay(2000)
    const countAfter = await client.evaluate(
      c => window.store.terminalCommandHistory.filter(i => i.cmd === c).length,
      cmd2
    )
    expect(countAfter).equal(countBefore)

    // ── a record containing a newline offers copy only ───────────────────────
    const multiCmd = `echo cmd-hist-multi-${ts}-a\necho cmd-hist-multi-${ts}-b`
    await client.evaluate(c => { window.store.addCmdHistory(c) }, multiCmd)
    await delay(500)
    const multiRow = client.locator(
      `.cmd-history-sidebar-item:has-text("cmd-hist-multi-${ts}")`
    )
    expect((await multiRow.getAttribute('class')).includes('fillable')).equal(false)
    const beforeMulti = await getTerminalContent(client)
    await multiRow.locator('.cmd-history-sidebar-cmd').click()
    await delay(1000)
    expect(await getTerminalContent(client)).equal(beforeMulti)

    // ── a long command shows its full text in the row tooltip ────────────────
    const longCmd = `echo cmd-hist-long-${ts}-${'x'.repeat(200)}`
    await client.evaluate(c => { window.store.addCmdHistory(c) }, longCmd)
    await delay(500)
    await client.locator(
      `.cmd-history-sidebar-item:has-text("cmd-hist-long-${ts}")`
    ).hover()
    await delay(1200)
    const tooltip = await client
      .locator('.ant-tooltip:not(.ant-tooltip-hidden)')
      .last()
      .innerText()
    expect(tooltip.includes(longCmd)).equal(true)

    await closeApp(electronApp, __filename)
    log('021: sidebar tests passed')
  })
})
