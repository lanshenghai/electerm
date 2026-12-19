/**
 * shortcut-backspace-input: the custom key handler intercepts a bare Backspace,
 * sends its own sequence over the socket and returns false, so xterm drops the
 * event and it never reaches term.onData. The suggestions mixin therefore never
 * saw the deletion: the typed line kept the deleted character (trusted), every
 * later query matched against the stale text, and re-typing appended to it -
 * suggestions stayed wrong until Enter / Ctrl+C / Ctrl+U reset the line.
 *
 * The contract pinned here: an intercepted char enters the same input pipeline
 * as an ordinary keystroke.
 *   - the handler sends exactly one sequence and returns false
 *   - the handler feeds that sequence to onInterceptedInput
 *   - onInterceptedInput edits the typed line and refreshes the query, so a
 *     retyped char appends to the sliced line
 */

const { describe, test } = require('node:test')
const assert = require('node:assert/strict')

// shortcut-handler reads window/document per event (recording guard,
// isInAntdInput); the suggestions ref holder reads window at module load.
// Plain stubs suffice - nothing here needs a real DOM.
globalThis.window = globalThis.window || { store: {} }
globalThis.window.store.addCmdHistory = globalThis.window.store.addCmdHistory || (() => {})
globalThis.document = globalThis.document || { activeElement: null }

const loadHandler = () => import('../../client/components/shortcuts/shortcut-handler.js')
const loadMixin = () => import('../../client/components/terminal/mixins/term-suggestions.js')

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

const keydown = (key, extra = {}) => ({
  key,
  code: key,
  type: 'keydown',
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  metaKey: false,
  isComposing: false,
  getModifierState: () => false,
  preventDefault () {},
  stopPropagation () {},
  ...extra
})

/**
 * A terminal component carrying the extended prototype: the handler methods
 * read props/socket/term and nothing else before the Backspace branch.
 */
async function handlerTerm () {
  const { shortcutExtend } = await loadHandler()
  class Terminal {}
  shortcutExtend(Terminal)
  const term = new Terminal()
  const sent = []
  const fed = []
  term.props = { config: { backspaceMode: '^?', shortcuts: {} }, tab: { id: 't1' } }
  term.term = {
    scrollToBottom () {},
    hasSelection: () => false,
    buffer: { active: { type: 'normal' } }
  }
  term.socket = { send: data => sent.push(data) }
  term.onInterceptedInput = data => fed.push(data)
  return { term, sent, fed }
}

describe('intercepted Backspace input', () => {
  test('the handler sends one sequence, drops the event and feeds the pipeline', async () => {
    const { term, sent, fed } = await handlerTerm()
    assert.equal(term.handleKeyboardEvent(keydown('Backspace')), false,
      'xterm must not process the event again')
    assert.deepEqual(sent, ['\x7f'])
    assert.deepEqual(fed, ['\x7f'], 'the deleted char must reach the input pipeline')
  })

  test('the sequence follows the configured backspace mode', async () => {
    const { term, sent, fed } = await handlerTerm()
    term.props.config.backspaceMode = '^H'
    term.handleKeyboardEvent(keydown('Backspace'))
    term.handleKeyboardEvent(keydown('Backspace', { shiftKey: true }))
    assert.deepEqual(sent, ['\x08', '\x7f'])
    assert.deepEqual(fed, ['\x08', '\x7f'])
  })

  test('onInterceptedInput slices the typed line and refreshes the query', async () => {
    const { suggestionsMixin } = await loadMixin()
    let rendered = ''
    const opened = []
    const ctx = Object.assign({}, suggestionsMixin, {
      props: {
        config: { showCmdSuggestions: true },
        tab: { id: 't1' },
        activeTabId: 't1'
      },
      cmdAddon: { hasShellIntegration: () => false },
      getCurrentInput: () => rendered,
      shouldUseManualHistory: () => false,
      getCursorPosition: () => ({ left: 1, top: 2, cellHeight: 16 }),
      openSuggestions: (pos, data) => opened.push(data),
      closeSuggestions: () => {}
    })
    ctx.resetTypedLine()
    ctx.handleInputEvent('a')
    ctx.handleInputEvent('b')
    // the intercepted Backspace: the shell deletes a char xterm never saw
    rendered = 'a'
    ctx.onInterceptedInput('\x7f')
    await sleep(150)
    assert.deepEqual(opened, ['a'], 'the query loses the deleted char')
    // the retyped char rides the normal xterm path
    rendered = 'ab'
    ctx.onData('b')
    await sleep(150)
    assert.deepEqual(opened, ['a', 'ab'], 'the retyped char appends to the sliced line')
  })
})
