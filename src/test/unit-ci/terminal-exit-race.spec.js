const { describe, test } = require('node:test')
const assert = require('node:assert/strict')

global.window = global.window || { xtermAddons: {} }
global.window.xtermAddons = global.window.xtermAddons || {}
global.window.store = { triggerResize () {} }
// A hidden document makes _enqueueWrite flush synchronously, so a test can
// hand output to the terminal and read the buffer straight back.
global.document = global.document || { hidden: true }

const loadMixin = () => import('../../client/components/terminal/mixins/term-suggestions.js')
const loadAddon = () => import('../../client/components/terminal/attach-addon-custom.js')
const loadTracker = () => import('../../client/components/terminal/command-tracker-addon.js')

// xterm parses writes in a macrotask: give the parser the loop it needs.
const turn = () => new Promise(resolve => setTimeout(resolve, 20))

// The `exit` teardown race, end to end.
//
// With shell integration the command tracker records history from the
// shell's `OSC 633;E;<cmd>` frames. For `exit` that frame rides the shell's
// FINAL output burst: the server flushes it and sends session-exit, the
// client's session-end teardown disposes the terminal, and xterm - which
// parses writes asynchronously - can be disposed before the frame is ever
// parsed. The frame is then lost and `exit` never reaches history.
//
// The mixin closes the race at the source: the keystroke line already
// proves the command when Enter lands, so an exit line is recorded there
// too (see terminal-typed-input.spec.js). These tests pin down both halves:
// the frame loss is real, and the keystroke path survives it.

describe('exit vs the teardown race', () => {
  test('a 633;E frame still unparsed when the terminal is disposed is lost', async t => {
    const { Terminal } = require('@xterm/xterm')
    const { CommandTrackerAddon } = await loadTracker()
    const term = new Terminal()
    const cmdAddon = new CommandTrackerAddon()
    cmdAddon.activate(term)
    const executed = []
    cmdAddon.onCommandExecuted(cmd => executed.push(cmd))

    term.write('\x1b]633;E;ls\x07')
    await turn()
    assert.deepEqual(executed, ['ls'], 'control: the parser reaches the frame when not raced')

    term.write('\x1b]633;E;exit\x07')
    term.dispose() // teardown wins: dispose before the parse macrotask runs
    await turn()
    assert.deepEqual(executed, ['ls'], 'the exit frame died with the terminal')
  })

  test('an unmarked nested shell records echoed commands until the parent resumes', async t => {
    const { Terminal } = require('@xterm/xterm')
    const { CommandTrackerAddon } = await loadTracker()
    const { suggestionsMixin } = await loadMixin()
    const term = new Terminal()
    const cmdAddon = new CommandTrackerAddon()
    term.loadAddon(cmdAddon)
    t.after(() => term.dispose())
    cmdAddon.setCommandTrackingSupported(true)
    const history = []
    window.store.addCmdHistory = cmd => history.push(cmd)
    cmdAddon.onCommandExecuted(cmd => history.push(cmd))
    const host = Object.assign({}, suggestionsMixin, {
      term, cmdAddon, props: { tab: { id: 'nested' } }, closeSuggestions () {}
    })
    host.resetTypedLine()
    const write = data => new Promise(resolve => term.write(data, resolve))
    const osc = data => `\x1b]633;${data}\x07`
    const submit = async (cmd, echo = true) => {
      for (const ch of cmd) host.handleInputEvent(ch)
      if (echo) await write(cmd)
      host.handleInputEvent('\r')
    }
    const parent = osc('A') + '$ ' + osc('B')
    const child = '\r\n[BOOTZ IDLE] root@host:/home/coherent# '
    await write(parent)
    await submit('su root')
    await write('\r\n' + osc('E;su root') + osc('C') + 'Password: ')
    await submit('hidden', false)
    await write(child)
    await submit('ls')
    await write(child)
    await submit('ls')
    await write(child)
    await submit('exit')
    await write('\r\n' + osc('D;0') + parent)
    await submit('pwd')
    await write('\r\n' + osc('E;pwd'))
    assert.deepEqual(history, ['su root', 'ls', 'ls', 'exit', 'pwd'])
  })

  test('exit typed at the prompt reaches history even when teardown wins the race', async t => {
    const { Terminal } = require('@xterm/xterm')
    const { default: AttachAddon } = await loadAddon()
    const { CommandTrackerAddon } = await loadTracker()
    const { suggestionsMixin } = await loadMixin()

    const term = new Terminal()
    const cmdAddon = new CommandTrackerAddon()
    cmdAddon.activate(term)
    // A bash-like session: the integration reports the command line via
    // 633;E, so hasCommandTracking() is true and shouldUseManualHistory()
    // defers to the frames - the setup the keystroke fallback must survive.
    cmdAddon.setCommandTrackingSupported(true)
    const recorded = []
    window.store.addCmdHistory = cmd => recorded.push(cmd)
    cmdAddon.onCommandExecuted(cmd => window.store.addCmdHistory(cmd))

    // the prompt arms shell integration, so the mixin defers history to frames
    term.write('\x1b]633;A\x07$ ')
    await turn()
    assert.equal(cmdAddon.hasShellIntegration(), true)

    // The component host: the real shouldUseManualHistory against the live
    // tracker, so history is expected to ride the 633;E frames - the very
    // setup where `exit` used to go missing.
    const host = Object.assign({}, suggestionsMixin, {
      // The Enter path attributes history to the submitting tab via
      // props.tab.id; only the id is needed here.
      props: { tab: { id: 'exit-race-tab' } },
      term,
      cmdAddon,
      closeSuggestions () {},
      canShowSuggestions: () => false
    })
    host.resetTypedLine()
    host.setUserTypeExit(false)

    // The user types `exit` and presses Enter: the keystroke line records it
    // right there, before any frame is written.
    for (const ch of 'exit') host.handleInputEvent(ch)
    term.write('exit')
    await turn()
    host.handleInputEvent('\r')
    assert.deepEqual(recorded, ['exit'], 'the keystroke line records it as Enter lands')

    // The shell's final burst carries the 633;E frame; session-exit flushes
    // it; teardown then disposes the terminal before the parse macrotask runs.
    const addon = new AttachAddon(term, {})
    t.after(() => addon.dispose())
    addon.writeToTerminal('\x1b]633;E;exit\x07')
    addon.onMsg({ data: '{"action":"session-exit"}' })
    term.dispose()
    await turn()

    assert.deepEqual(recorded, ['exit'], 'the discarded frame changed nothing')
    assert.equal(host.isUserTypeExit(), true, 'the session-end latch still arms')
  })
})
