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
 * the unstripped device prompt.
 */
async function fakeTerm ({ buffer = '' } = {}) {
  const { suggestionsMixin } = await loadMixin()
  const state = { bufferReads: 0, opened: [] }
  const term = Object.assign({}, suggestionsMixin, {
    getCurrentInput () {
      state.bufferReads++
      return buffer
    },
    shouldUseManualHistory: () => true,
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
    assert.equal(state.bufferReads, 0, 'the unparseable row is never consulted')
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
    const { term, state } = await fakeTerm({ buffer: '<HOST>exit' })
    type(term, 'exit')
    term._debouncedOpenSuggestions()
    await sleep(150)
    assert.deepEqual(state.opened, ['exit'], 'the query matches what was typed')
    assert.equal(state.bufferReads, 0)
  })

  test('the suggestion query falls back to the buffer when untrusted', async () => {
    const { term, state } = await fakeTerm({ buffer: 'ls -la' })
    type(term, 'ls')
    term.handleInputEvent('\x1b[A')
    term._debouncedOpenSuggestions()
    await sleep(150)
    assert.deepEqual(state.opened, ['ls -la'])
    assert.ok(state.bufferReads >= 1)
  })

  test('an empty trusted line keeps the dropdown closed', async () => {
    const { term, state } = await fakeTerm({ buffer: '<HOST>' })
    term._debouncedOpenSuggestions()
    await sleep(150)
    assert.deepEqual(state.opened, [], 'the bare prompt is not a query')
  })
})
