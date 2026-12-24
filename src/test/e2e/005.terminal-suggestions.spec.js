const { _electron: electron } = require('@playwright/test')
const { test: it, expect } = require('@playwright/test')
const { describe } = it
const delay = require('./common/wait')
const appOptions = require('./common/app-options')
const extendClient = require('./common/client-extend')

describe('Terminal Suggestions Dropdown', function () {
  let electronApp
  let client
  it.beforeEach(async () => {
    electronApp = await electron.launch(appOptions)
    client = await electronApp.firstWindow()
    extendClient(client, electronApp)
    await delay(4500)
    await client.evaluate(() => {
      return window.store.setConfig({
        showCmdSuggestions: true
      })
    })
  })
  it.afterEach(async () => {
    await electronApp?.close()
    electronApp = undefined
  })

  it('shows a different bulb color when suggestions are suppressed', async function () {
    const bulb = client.locator('.terminal-footer-suggestions:visible')
    const write = data => client.evaluate(data => new Promise(resolve => {
      window.refs.get('term-' + window.store.activeTabId).term.write(data, resolve)
    }), data)

    await expect(bulb).toHaveCount(1)
    await expect(bulb).toHaveAttribute('aria-pressed', 'true')
    await write('\r\n\x1b]633;A\x07test$ \x1b]633;B\x07')
    await expect(bulb).toHaveAttribute('data-suppressed', 'false')
    const enabledColor = await bulb.evaluate(el => window.getComputedStyle(el).color)
    await write('\x1b[?1049h')
    await expect(bulb).toHaveAttribute('data-suppressed', 'true')
    await expect(bulb).toHaveAttribute('aria-pressed', 'true')
    await expect(bulb).not.toHaveCSS('color', enabledColor)
    await write('\x1b[?1049l\r\n\x1b]633;A\x07test$ \x1b]633;B\x07')
    await expect(bulb).toHaveAttribute('data-suppressed', 'false')
    await expect(bulb).toHaveCSS('color', enabledColor)
    await bulb.click()
    await expect(bulb).toHaveAttribute('aria-pressed', 'false')
    await bulb.click()
    await expect(bulb).toHaveAttribute('aria-pressed', 'true')
    await expect(bulb).toHaveCount(1)
  })

  it('puts whole-command prefixes at the top even above the cursor', async function () {
    await client.evaluate(() => {
      window.store.addCmdHistory('echo vi')
      window.store.addCmdHistory('vim')
      window.store.addBatchInput('vi test-config.txt')
    })
    await client.evaluate(() => {
      window.refsStatic.get('terminal-suggestions').openSuggestions({
        left: 100,
        top: window.innerHeight - 50,
        cellHeight: 16
      }, 'vi')
    })
    const commands = client.locator('.terminal-suggestions-wrap.reverse .suggestion-item')
    await expect(commands.first()).toContainText('vi test-config.txt')
  })

  it('shows the AI action without rendering the empty list', async function () {
    const partialCommand = 'echo test-unique'
    await client.getByRole('textbox', { name: 'Terminal input' }).focus()
    await client.keyboard.press('Enter')
    await delay(300)
    await client.evaluate(partialCommand => {
      const { store } = window
      store.saveAIConfig({ ...store.newAIConfig(), apiKeyAI: 'test-key' })
      store.addCmdHistory(partialCommand + '-previous')
    }, partialCommand)
    // Type the partial command and check initial suggestions count
    await client.keyboard.type(partialCommand)

    // Verify suggestions panel is visible
    const suggestionElement = await client.locator('.terminal-suggestions-wrap').first()
    await expect(suggestionElement).toBeVisible()

    // Count initial suggestions for our partial command
    await expect(suggestionElement.locator('.suggestion-item')).toHaveCount(1)

    // Continue typing to make it a unique command
    await client.keyboard.type('-command-' + Date.now())

    // Verify AI suggestions button
    const aiSuggestionsButton = await client.locator('.terminal-suggestions-sticky div').first()
    await expect(aiSuggestionsButton).toBeVisible()
    await expect(aiSuggestionsButton).toHaveText('Get AI suggestions')
    await expect(suggestionElement.locator('.terminal-suggestions-list')).toHaveCount(0)

    // Press Enter to execute command
    await client.keyboard.press('Enter')
    await expect(suggestionElement).toBeHidden()
  })

  it('closes the popup when a refreshed query has no matches and AI is unconfigured', async function () {
    await client.evaluate(() => {
      window.et.disableAIFeature = false
      window.store.setItems('aiConfigs', [])
      window.store.addCmdHistory('dropdown-gray-bar')
    })
    const dropdown = client.locator('.terminal-suggestions-wrap')
    const match = dropdown.locator('.suggestion-item', { hasText: 'dropdown-gray-bar' })
    await client.getByRole('textbox', { name: 'Terminal input' }).focus()
    await client.keyboard.press('Enter')
    await delay(300)
    await client.keyboard.type('dropdown-gray-ba')
    await expect(match).toBeVisible()

    await client.keyboard.type('zz')
    await expect(dropdown).toHaveCount(0)

    await client.keyboard.press('Backspace')
    await client.keyboard.press('Backspace')
    await expect(match).toBeVisible()
  })

  it('should refresh suggestions after Backspace deletes a character', async function () {
    await delay(1500)
    await client.evaluate(() => {
      window.store.addCmdHistory('bs-alpha1')
      window.store.addCmdHistory('bs-alph2')
    })
    const dropdown = client.locator('.terminal-suggestions-wrap').first()
    const item = cmd => dropdown.locator('.suggestion-item', { hasText: cmd })

    // Terminal-generated escape sequences (DA1 / CPR / focus responses) ride
    // the input path during startup and mark the typed line untrusted, which
    // would hide the Backspace bug behind the buffer fallback. Submitting an
    // empty line resets it to a trusted line, so the query below comes from
    // the keystrokes - the path network gear sessions live on.
    await client.keyboard.press('Enter')
    await delay(300)

    // 'bs-alph2' has no second 'a', so the longer query cannot match it
    await client.keyboard.type('bs-alpha')
    await delay(400)
    await expect(dropdown).toBeVisible()
    await expect(item('bs-alpha1')).toBeVisible()
    await expect(item('bs-alph2')).toHaveCount(0)

    // Backspace is intercepted by the shortcut handler and never reaches
    // term.onData; the typed line used to keep the deleted character, so the
    // query stayed 'bs-alpha' and 'bs-alph2' never appeared. Deleting the 'a'
    // makes the query 'bs-alph', which both commands match.
    await client.keyboard.press('Backspace')
    await delay(400)
    await expect(item('bs-alpha1')).toBeVisible()
    await expect(item('bs-alph2')).toBeVisible()

    // Retyping the deleted char appends to the sliced line: the query is
    // 'bs-alpha' again and 'bs-alph2' drops out.
    await client.keyboard.type('a')
    await delay(400)
    await expect(item('bs-alpha1')).toBeVisible()
    await expect(item('bs-alph2')).toHaveCount(0)

    // leave the prompt clean for teardown
    await client.keyboard.press('Control+c')
    await expect(dropdown).toBeHidden()
  })

  it('should hide suggestions with Escape and keep them hidden', async function () {
    await delay(1500)
    await client.evaluate(() => {
      window.store.addCmdHistory('esc-alpha1')
      window.store.addCmdHistory('esc-alpha2')
    })
    const dropdown = client.locator('.terminal-suggestions-wrap').first()
    const item = cmd => dropdown.locator('.suggestion-item', { hasText: cmd })
    // Reads the keystroke line through the terminal component instance:
    // getTypedInput() returns the text while the line is trusted, null once
    // any pty input has marked it untrusted.
    const readTypedInput = () => client.evaluate(() => {
      // xterm.js builds its own DOM inside a React-rendered container, so
      // the fiber key sits on an ancestor, not on .xterm itself
      let el = document.querySelector('.xterm')
      let fk = null
      while (el && !fk) {
        fk = Object.keys(el).find(k => k.startsWith('__reactFiber$'))
        if (!fk) el = el.parentElement
      }
      if (!el) return 'no fiber'
      let fiber = el[fk]
      while (fiber) {
        const sn = fiber.stateNode
        if (sn && typeof sn === 'object' && typeof sn.getTypedInput === 'function') {
          return sn.getTypedInput()
        }
        fiber = fiber.return
      }
      return 'no component'
    })
    // Enter resets the typed line to trusted (startup escape sequences
    // otherwise mark it untrusted and the buffer fallback would mask the
    // reopen)
    await client.keyboard.press('Enter')
    await delay(300)
    await client.keyboard.type('esc-alpha')
    await delay(400)
    await expect(dropdown).toBeVisible()
    // Esc closes the list and must not reach the pty: a forwarded '\x1b'
    // marks the typed line untrusted and re-triggers the debounced open,
    // which pops the list back up ~80ms later wherever the shell keeps the
    // rendered line on ESC (bash/zsh/network gear). The e2e shell
    // (PowerShell/PSReadLine) erases the input line on ESC, so the reopen
    // is masked here and the hidden assertion alone cannot fail pre-fix -
    // the typed-line check can: only a swallowed Esc leaves it trusted.
    await client.keyboard.press('Escape')
    await delay(500)
    await expect(dropdown).toBeHidden()
    expect(await readTypedInput()).toBe('esc-alpha')
    // The line itself survives the Esc: '1' completes 'esc-alpha1', which
    // matches the history again
    await client.keyboard.type('1')
    await delay(400)
    await expect(item('esc-alpha1')).toBeVisible()
    // ---- the pending-debounce race: a keystroke schedules the 80ms open
    // and Esc lands before it fires; the close must cancel the pending open
    // instead of letting it resurrect the list
    await client.keyboard.press('Control+c')
    await delay(300)
    await client.keyboard.type('esc-alph')
    await delay(400)
    await expect(dropdown).toBeVisible()
    await client.keyboard.type('a')
    await client.keyboard.press('Escape')
    await delay(500)
    await expect(dropdown).toBeHidden()
    expect(await readTypedInput()).toBe('esc-alpha')
    // leave the prompt clean for teardown
    await client.keyboard.press('Control+c')
    await expect(dropdown).toBeHidden()
  })

  it('should run the typed line on Enter when nothing is selected', async function () {
    await delay(1500)
    await client.evaluate(() => {
      window.store.addCmdHistory('echo qq1')
      window.store.addCmdHistory('echo qq2')
      window.store.addCmdHistory('echo zz1')
      window.store.addCmdHistory('echo zz2')
    })
    const dropdown = client.locator('.terminal-suggestions-wrap').first()
    // Reads every buffer line through the terminal component instance:
    // what the shell actually ran shows up as its own output line.
    const readBufferLines = () => client.evaluate(() => {
      // xterm.js builds its own DOM inside a React-rendered container, so
      // the fiber key sits on an ancestor, not on .xterm itself
      let el = document.querySelector('.xterm')
      let fk = null
      while (el && !fk) {
        fk = Object.keys(el).find(k => k.startsWith('__reactFiber$'))
        if (!fk) el = el.parentElement
      }
      if (!el) return null
      let fiber = el[fk]
      while (fiber) {
        const sn = fiber.stateNode
        if (sn && typeof sn === 'object' && typeof sn.getTypedInput === 'function') {
          const buffer = sn.term.buffer.active
          const lines = []
          const start = Math.max(0, buffer.length - 300)
          for (let i = start; i < buffer.length; i++) {
            lines.push(buffer.getLine(i).translateToString(true))
          }
          return lines
        }
        fiber = fiber.return
      }
      return null
    })
    // Enter resets the typed line to trusted (startup escape sequences
    // otherwise mark it untrusted and the buffer fallback takes over)
    await client.keyboard.press('Enter')
    await delay(300)
    // ---- Phase 1: the list is open with only the default highlight - no
    // arrow, no hover. Enter must run the typed line as it is, not replace
    // it with the highlighted suggestion ('echo qq1' would print 'qq1').
    await client.keyboard.type('echo qq')
    await delay(400)
    await expect(dropdown).toBeVisible()
    await expect(dropdown.locator('.suggestion-item', { hasText: 'echo qq1' })).toBeVisible()
    // A freshly opened list carries no explicit selection: no row may wear
    // the selected look, because Enter runs the typed line as it is
    await expect(dropdown.locator('.suggestion-item.selected')).toHaveCount(0)
    await client.keyboard.press('Enter')
    await delay(600)
    await expect(dropdown).toBeHidden()
    let lines = await readBufferLines()
    expect(lines.some(line => line === 'qq')).toBe(true)
    // keep the history clean for a re-run: the executed line would
    // otherwise match its own query as an exact hit next time
    await client.evaluate(() => window.store.deleteCmdHistory('echo qq'))
    // ---- Phase 2: an explicit selection still accepts - the first
    // ArrowDown lands on the first row (it must not skip over it) and a
    // second press moves to the second; Enter completes to the highlight
    // Cursor input invalidates the keystroke line before the query starts.
    await client.keyboard.press('ArrowLeft')
    await client.keyboard.type('echo zz')
    await delay(400)
    await expect(dropdown).toBeVisible()
    await client.keyboard.press('ArrowDown')
    // Moving the highlight is an explicit selection: exactly one row wears
    // the selected look - the first item, not the second
    await expect(dropdown.locator('.suggestion-item.selected')).toHaveCount(1)
    await expect(dropdown.locator('.suggestion-item').nth(0)).toHaveClass(/selected/)
    await client.keyboard.press('ArrowDown')
    await expect(dropdown.locator('.suggestion-item.selected')).toHaveCount(1)
    await expect(dropdown.locator('.suggestion-item').nth(1)).toHaveClass(/selected/)
    await client.keyboard.press('Enter')
    await delay(600)
    await expect(dropdown).toBeHidden()
    lines = await readBufferLines()
    expect(lines.some(line => /echo zz[12]$/.test(line))).toBe(true)
    expect(lines.some(line => /^zz[12]$/.test(line))).toBe(false)
    // ---- Phase 3: pointing at a row with the mouse is an explicit
    // selection too - hover moves the highlight and Enter accepts it
    await client.keyboard.press('Control+c')
    await delay(300)
    await client.keyboard.type('echo qq')
    await delay(400)
    await expect(dropdown).toBeVisible()
    await dropdown.locator('.suggestion-item', { hasText: 'echo qq2' }).hover()
    // Pointer selection wears the same selected look
    await expect(dropdown.locator('.suggestion-item', { hasText: 'echo qq2' })).toHaveClass(/selected/)
    await client.keyboard.press('Enter')
    await delay(600)
    await expect(dropdown).toBeHidden()
    lines = await readBufferLines()
    expect(lines.some(line => /echo qq[12]$/.test(line))).toBe(true)
    // leave the prompt clean for teardown
    await client.keyboard.press('Control+c')
    await expect(dropdown).toBeHidden()
  })
})
