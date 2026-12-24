const { describe, test } = require('node:test')
const assert = require('node:assert/strict')

// term-suggestions.js pulls in the component ref holder, which touches
// `window` at module load. Nothing here needs a real DOM.
globalThis.window = globalThis.window || { store: {} }

const loadMixin = () => import('../../client/components/terminal/mixins/term-suggestions.js')
const loadTypedLine = () => import('../../client/components/terminal/typed-line.js')

const type = (term, text) => {
  for (const ch of text) {
    term.handleInputEvent(ch)
  }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

/**
 * A bare object standing in for the terminal component. `buffer` is what the
 * rendered row reads as (`getCurrentInput`); on network gear that row carries
 * the unstripped device prompt. `shellIntegration` arms the command tracker and
 * `commandTrackingSupported` says whether its integration reports the command
 * line (633;E), so the real `shouldUseManualHistory` decides who records.
 */
async function fakeTerm ({ buffer = '', prompt = '', shellIntegration = false, commandTrackingSupported = true } = {}) {
  const { suggestionsMixin } = await loadMixin()
  const state = { bufferReads: 0, opened: [] }
  const term = Object.assign({}, suggestionsMixin, {
    // The Enter path attributes history to the submitting tab via
    // props.tab.id; the methods that need more props are overridden below.
    props: { tab: { id: 'test-tab' } },
    getCurrentInput () {
      state.bufferReads++
      return this.typedLine?.trusted && !this.typedLine.text ? prompt : buffer
    },
    cmdAddon: {
      hasShellIntegration: () => shellIntegration,
      hasCommandTracking: () => shellIntegration && commandTrackingSupported,
      getTrackedPromptInput: () => shellIntegration ? '' : null
    },
    canShowSuggestions: () => true,
    getCursorPosition: () => ({ left: 1, top: 2, cellHeight: 16 }),
    openSuggestions: (pos, data) => state.opened.push(data),
    closeSuggestions: () => {}
  })
  term.resetTypedLine()
  term.setUserTypeExit(false)
  return { term, state }
}

const captureHistory = () => {
  const recorded = []
  globalThis.window.store.addCmdHistory = cmd => { recorded.push(cmd) }
  return recorded
}

describe('typed line', () => {
  test('tab completion fills in text the user did not type', async () => {
    const { applyTypedInput, emptyTypedLine } = await loadTypedLine()
    const line = { text: 'ex', trusted: true }
    assert.deepEqual(
      applyTypedInput(line, '\t'),
      { text: 'ex', trusted: false },
      'the composed line stops proving itself after completion'
    )
    assert.deepEqual(applyTypedInput(line, ''), line, 'an empty chunk is a no-op')
    assert.deepEqual(applyTypedInput(emptyTypedLine(), 'a'), { text: 'a', trusted: true })
  })

  test('endsWithBoundary needs a word or prompt boundary before the suffix', async () => {
    const { endsWithBoundary } = await loadTypedLine()
    // What a rendered network-gear row looks like: the prompt is not stripped.
    assert.equal(endsWithBoundary('<HOST>exit', 'exit'), true)
    assert.equal(endsWithBoundary('[Sysname]exit', 'exit'), true)
    assert.equal(endsWithBoundary('$ exit', 'exit'), true)
    assert.equal(endsWithBoundary('exit', 'exit'), true, 'the whole line')
    // A mid-word suffix must not match, or Enter would be handed to the shell
    // for a command the user never finished typing.
    assert.equal(endsWithBoundary('myexit', 'exit'), false)
    assert.equal(endsWithBoundary('reexit', 'exit'), false)
    assert.equal(endsWithBoundary('', 'exit'), false)
    assert.equal(endsWithBoundary('ex', 'exit'), false, 'suffix longer than the line')
    assert.equal(endsWithBoundary('exit', ''), false, 'an empty suffix never matches')
    assert.equal(endsWithBoundary('<HOST>exit 5', 'exit'), false, 'only the line end counts')
  })
})

describe('suggestions mixin: the trusted typed line', () => {
  test('alternate-screen input is ignored and a pending suggestion is discarded', async () => {
    const { term, state } = await fakeTerm({ buffer: 'ls' })
    const active = { type: 'normal' }
    term.term = { buffer: { active } }
    type(term, 'ls')
    term._debouncedOpenSuggestions()
    active.type = 'alternate'
    term.onTerminalWrite()
    term.handleInputEvent('i')
    assert.equal(term.getTypedInput(), 'ls')
    active.type = 'normal'
    await sleep(150)
    assert.deepEqual(state.opened, [])
  })

  test('suggestions follow the tracked prompt through command execution and redraw', async () => {
    const { Terminal } = require('@xterm/headless')
    const { CommandTrackerAddon } = await import('../../client/components/terminal/command-tracker-addon.js')
    const { term, state } = await fakeTerm()
    const xterm = new Terminal({ allowProposedApi: true, cols: 12 })
    term.term = xterm
    term.getCurrentInput = (await loadMixin()).suggestionsMixin.getCurrentInput
    term.cmdAddon = new CommandTrackerAddon()
    xterm.loadAddon(term.cmdAddon)
    const write = data => new Promise(resolve => xterm.write(data, resolve))

    try {
      await write('\x1b]633;A\x07host$ ')
      assert.equal(term.isCommandInput(), true)
      assert.equal(term.isCommandSuggestionSuppressed(), false)
      await write('\x1b]633;E;vim\x07\x1b]633;C\x07\r\n')
      term.onData('i')
      await write('i\x1b]633;D;0\x07')
      assert.equal(term.isCommandInput(), false)
      assert.equal(term.isCommandSuggestionSuppressed(), true)
      assert.equal(term.getTypedInput(), '')
      assert.deepEqual(state.opened, [])

      // An earlier OSC frame left integration active, but this prompt has
      // no position marker (for example, after entering a nested shell).
      await write('\r\nhost$ ')
      assert.equal(term.cmdAddon.hasShellIntegration(), true)
      assert.equal(term.cmdAddon.getTrackedPromptInput(), null)
      assert.equal(term.isCommandSuggestionSuppressed(), false)
      term.onData('p')
      term.onData('w')
      await write('pw')
      await sleep(150)
      assert.deepEqual(state.opened, ['pw'])
      term.resetTypedLine()

      await write('\r\n\x1b]633;A\x07\x1b]633;E;render_prompt\x07\x1b]633;C\x07host$ \x1b]633;B\x07')
      const readPrompt = term.cmdAddon.getTrackedPromptInput.bind(term.cmdAddon)
      let promptReads = 0
      term.cmdAddon.getTrackedPromptInput = () => {
        promptReads++
        return readPrompt()
      }
      for (const ch of 'ls -la /tmp') {
        term.onData(ch)
        term.onTerminalWrite()
      }
      assert.equal(promptReads, 1, 'only the first keystroke checks the prompt synchronously')
      await write('ls -la /tmp')
      await sleep(150)
      assert.equal(promptReads, 2, 'the debounced refresh reads the prompt once')
      assert.deepEqual(state.opened, ['pw', 'ls -la /tmp'])
    } finally {
      xterm.dispose()
    }
  })

  test('getTypedInput exposes the composed line while it proves itself', async () => {
    const { term } = await fakeTerm()
    assert.equal(term.getTypedInput(), '', 'an untouched line is empty, not unknown')
    type(term, 'exit')
    assert.equal(term.getTypedInput(), 'exit')
    term.handleInputEvent('\t')
    assert.equal(term.getTypedInput(), null, 'tab completion ends the proof')

    const recalled = await fakeTerm()
    type(recalled.term, 'ls')
    recalled.term.handleInputEvent('\x1b[A')
    assert.equal(recalled.term.getTypedInput(), null, 'history recall ends the proof')
  })

  test('Enter records the typed line, not the prompt-prefixed buffer row', async () => {
    const recorded = captureHistory()
    // A Comware row: the prompt `<NMYC-WH-FH-MSR3600>` matches no shape
    // `getCurrentInput` knows, so the buffer read returns the whole row.
    const { term, state } = await fakeTerm({ buffer: '<NMYC-WH-FH-MSR3600>exit' })
    type(term, 'exit')
    term.handleInputEvent('\r')
    assert.deepEqual(recorded, ['exit'], 'a deliberate exit lands as exit')
    assert.ok(state.bufferReads > 0, 'the visible echo confirms the command')
  })

  test('silent input never reaches suggestions or history', async () => {
    const recorded = captureHistory()
    for (const detected of [true, false]) {
      const { term, state } = await fakeTerm({ prompt: 'Password: ', buffer: 'Password: ' })
      term.attachAddon = { _passwordPromptDetected: detected }
      type(term, 'exit secret')
      term._debouncedOpenSuggestions()
      await sleep(150)
      term.handleInputEvent('\r')
      assert.deepEqual(state.opened, [])
      assert.deepEqual(recorded, [])
    }
  })

  test('Enter on an untouched device line records nothing', async () => {
    const recorded = captureHistory()
    const { term, state } = await fakeTerm({ buffer: '<NMYC-WH-FH-MSR3600>' })
    term.handleInputEvent('\r')
    assert.deepEqual(recorded, [], 'the bare prompt is not a command')
    assert.equal(state.bufferReads, 0)
  })

  test('a line edited behind our back falls back to the buffer', async () => {
    const recorded = captureHistory()
    const { term, state } = await fakeTerm({ buffer: 'ls -la' })
    type(term, 'x')
    term.handleInputEvent('\x1b[A')
    term.handleInputEvent('\r')
    assert.deepEqual(recorded, ['ls -la'])
    assert.ok(state.bufferReads >= 1, 'the buffer is the only remaining source')
  })

  test('tab completion records the completed line from the buffer', async () => {
    const recorded = captureHistory()
    const { term } = await fakeTerm({ buffer: 'display current-configuration' })
    type(term, 'dis')
    term.handleInputEvent('\t')
    term.handleInputEvent('\r')
    assert.deepEqual(recorded, ['display current-configuration'])
  })

  test('a programmatically rewritten line loses its proof', async () => {
    const recorded = captureHistory()
    const { term, state } = await fakeTerm({ buffer: 'exit' })
    type(term, 'ex')
    term.invalidateTypedLine()
    term.handleInputEvent('\r')
    assert.deepEqual(recorded, ['exit'], 'the buffer - what the echo confirms - is recorded')
    assert.ok(state.bufferReads >= 1)
  })

  test('the suggestion query prefers the typed line over the buffer row', async () => {
    const { term, state } = await fakeTerm({ prompt: '<HOST>', buffer: '<HOST>exit' })
    type(term, 'exit')
    term._debouncedOpenSuggestions()
    await sleep(150)
    assert.deepEqual(state.opened, ['exit'], 'the query matches what was typed')
    assert.ok(state.bufferReads > 0)
  })

  test('the suggestion query falls back to the buffer when untrusted', async () => {
    const { term, state } = await fakeTerm({ prompt: '$ ', buffer: '$ ls -la' })
    type(term, 'ls')
    term.handleInputEvent('\x1b[A')
    term._debouncedOpenSuggestions()
    await sleep(150)
    assert.deepEqual(state.opened, ['ls -la'])
    assert.ok(state.bufferReads >= 1)
  })

  test('echoed editor input on the normal screen does not open suggestions without shell integration', async () => {
    const { term, state } = await fakeTerm({ buffer: 'ls' })
    term.term = { buffer: { active: { type: 'normal' } } }
    term.onData('l')
    term.onData('s')
    await sleep(150)
    assert.deepEqual(state.opened, [])
  })

  test('an empty trusted line keeps the dropdown closed', async () => {
    const { term, state } = await fakeTerm({ buffer: '<HOST>' })
    term._debouncedOpenSuggestions()
    await sleep(150)
    assert.deepEqual(state.opened, [], 'the bare prompt is not a query')
  })
})

describe('suggestions mixin: exit with shell integration active', () => {
  // With the command tracker active, history normally rides the shell's
  // 633;E frames. For an exit line that frame rides the shell's FINAL burst:
  // the session-end teardown disposes the terminal, and xterm parses writes
  // in a macrotask, so the frame can be discarded before the parser ever runs
  // and `exit` never reaches history. The keystroke line already proves the
  // command at Enter, so it is recorded there too; the exit latch armed at
  // that moment makes the frame path (term-init.js) skip the same execution
  // if the frame does arrive late (slow teardown, nested shells).

  test('Enter records a typed exit even with shell integration active', async () => {
    const recorded = captureHistory()
    const { term } = await fakeTerm({ buffer: 'exit', shellIntegration: true })
    type(term, 'exit')
    term.handleInputEvent('\r')
    assert.deepEqual(recorded, ['exit'])
    assert.equal(term.isUserTypeExit(), true, 'the session-end latch still arms')
  })

  test('logout and quit take the same path', async () => {
    const recorded = captureHistory()
    const { term } = await fakeTerm({ buffer: 'logout', shellIntegration: true })
    type(term, 'logout')
    term.handleInputEvent('\r')
    assert.deepEqual(recorded, ['logout'])
  })

  test('other commands stay with the integration recorder', async () => {
    const recorded = captureHistory()
    const { term } = await fakeTerm({ buffer: 'ls -la', shellIntegration: true })
    type(term, 'ls -la')
    term.handleInputEvent('\r')
    assert.deepEqual(recorded, [], 'the 633;E frame owns non-exit commands')
  })

  test('a half-active integration (no 633;E) falls back to manual recording', async () => {
    const recorded = captureHistory()
    // The PowerShell and sh/ash integrations report the cwd and prompt
    // markers (633;A / 633;P) but hook no command execution, so 633;E never
    // arrives. hasCommandTracking() is false for them, so the manual Enter
    // path owns recording — with it off, nothing would land in history.
    const { term } = await fakeTerm({ buffer: 'ls -la', shellIntegration: true, commandTrackingSupported: false })
    type(term, 'ls -la')
    term.handleInputEvent('\r')
    assert.deepEqual(recorded, ['ls -la'])
  })

  test('an untrusted line proves nothing, even if it reads as exit', async () => {
    const recorded = captureHistory()
    const { term } = await fakeTerm({ buffer: 'exit', shellIntegration: true })
    type(term, 'ex')
    term.handleInputEvent('\t')
    term.handleInputEvent('\r')
    assert.deepEqual(recorded, [], 'tab completion ends the keystroke proof')
  })
})
