import { debounce } from 'lodash-es'
import { refsStatic } from '../../common/ref.js'
import {
  emptyTypedLine,
  applyTypedInput,
  isExitCommandLine
} from '../typed-line.js'

/**
 * How long a submitted exit/logout line still explains the connection going
 * away.
 *
 * The typed line alone can not prove the session ended: `exit` also leaves a
 * shell nested inside the session - `su`, `bash`, `tmux`, a second ssh, a
 * `psql`/`python` REPL - while the connection stays up. The latch used to
 * survive that, so the next unrelated close (server idle timeout, a network
 * blip minutes later) closed the tab on the spot: no "session stopped"
 * notice, no auto reconnect, scrollback gone (#4629). An `exit` at the
 * outermost shell kills the pty right away, so the honest window is short.
 */
export const exitCloseWindow = 5000

// Fallback for shells and network devices that do not emit prompt markers.
const promptEnding = /(?:[$#>%] *|\] +|\) +|^\[[\w.~/:-]+\])$/u

/**
 * Command suggestions: reading the current input straight from the terminal
 * buffer, positioning the dropdown at the cursor, and the password prompt
 * variant triggered by the shell integration OSC sequences.
 */
export const suggestionsMixin = {
  getCursorPosition () {
    if (!this.term) return null

    // Get the active buffer and cursor position
    const buffer = this.term.buffer.active
    const cursorRow = buffer.cursorY
    const cursorCol = buffer.cursorX

    // Get dimensions from term element
    const termElement = this.term.element
    if (!termElement) return null

    // Get the exact position of the terminal element
    const termRect = termElement.getBoundingClientRect()

    // Calculate cell dimensions
    const cellWidth = termRect.width / this.term.cols
    const cellHeight = termRect.height / this.term.rows

    // Calculate absolute position relative to terminal element
    const left = Math.floor(termRect.left + (cursorCol * cellWidth))
    const top = Math.floor(termRect.top + ((cursorRow + 1) * cellHeight))

    return {
      cellWidth,
      cellHeight,
      left,
      top
    }
  },

  canShowSuggestions () {
    return this.props.config.showCmdSuggestions && this.props.tab.id === this.props.activeTabId
  },

  isAlternateScreen () {
    return this.term?.buffer?.active?.type === 'alternate'
  },

  isCommandInput (rendered) {
    return !this.cmdAddon?.hasShellIntegration() || !this.isCommandSuggestionSuppressed(rendered)
  },

  closeSuggestions () {
    this.waitingForInputEcho = false
    if (this.props.tab.id !== this.props.activeTabId) return
    // A debounced open may still be pending (a late keystroke or an echo
    // refresh scheduled it); cancel it, or it fires after this close and
    // re-opens the list.
    this._openSuggestionsDebounced?.cancel()
    refsStatic
      .get('terminal-suggestions')
      ?.closeSuggestions()
  },

  openSuggestions (cursorPos, data) {
    refsStatic
      .get('terminal-suggestions')
      ?.openSuggestions(cursorPos, data)
  },

  /**
   * Read current input directly from terminal buffer
   * This is more reliable than tracking character-by-character
   */
  getCurrentInput (includePrompt = false) {
    if (!this.term) return ''

    const buffer = this.term.buffer.active
    const cursorY = buffer.cursorY
    const cursorX = buffer.cursorX

    // Get the current line from buffer (baseY + cursorY gives absolute position)
    const absoluteY = buffer.baseY + cursorY
    const line = buffer.getLine(absoluteY)
    if (!line) return ''

    // Get text from start of line up to cursor position
    let lineText = line.translateToString(!includePrompt, 0, cursorX)
    if (includePrompt) {
      let row = absoluteY
      while (row > 0 && buffer.getLine(row)?.isWrapped) {
        lineText = buffer.getLine(--row).translateToString(false) + lineText
      }
      return lineText
    }

    // Try to extract command after prompt
    // Common prompt endings with trailing space
    const promptEndings = ['$ ', '# ', '> ', '% ', '] ', ') ']

    let commandStart = 0
    for (const ending of promptEndings) {
      const idx = lineText.lastIndexOf(ending)
      if (idx !== -1 && idx + ending.length > commandStart) {
        commandStart = idx + ending.length
      }
    }

    return lineText.slice(commandStart)
  },

  /**
   * The line was rewritten programmatically - a suggestion was inserted - so
   * the keystroke tracking no longer describes it. Drop the proof rather than
   * seed trusted text: the backspace rewrite may not land exactly as expected
   * on every device, and readers falling back to the rendered buffer (which
   * the echo keeps honest) can not then record a command that never ran.
   */
  invalidateTypedLine () {
    this.typedLine = { text: '', trusted: false }
  },

  /**
   * The line composed from keystrokes, when the line proves itself: the
   * typed line only stays trusted while every chunk arrived as an editable
   * keystroke (no cursor keys, history recall, paste, IME, tab completion).
   * Returns `null` when the line can not be trusted, meaning the rendered
   * buffer is the only remaining source - on network gear that row carries
   * an unstripped device prompt (`<HOST>exit`), so prefer this whenever it
   * is not `null`.
   * @returns {string|null}
   */
  getTypedInput () {
    const line = this.typedLine || emptyTypedLine()
    return line.trusted === true ? line.text : null
  },

  // Keystrokes also arrive for silent reads such as sudo and read -s.
  // Only use composed text for history or lookup after it appears on screen.
  getEchoedInput () {
    if (this.attachAddon?._passwordPromptDetected) return ''
    const typed = this.getTypedInput()
    if (typed === null) return this.getCurrentInput()
    if (!typed) return ''
    const rendered = this.getCurrentInput(true)
    return rendered !== this.inputBeforeTyping && rendered.endsWith(typed) ? typed : ''
  },

  getCommandSuggestionInput () {
    if (this.isAlternateScreen()) return null
    const tracked = this.cmdAddon?.getTrackedPromptInput?.()
    if (tracked != null) return tracked

    // Echo also happens in editors on the normal screen. Require a
    // recognizable prompt before typing and check it is still present.
    const prompt = this.inputBeforeTyping
    if (!prompt || !promptEnding.test(prompt)) return null
    const rendered = this.getCurrentInput(true)
    return rendered.startsWith(prompt) ? rendered.slice(prompt.length) : null
  },

  isCommandSuggestionSuppressed (rendered) {
    if (this.isAlternateScreen()) return true
    if (this.cmdAddon?.getTrackedPromptInput() != null) return false

    rendered ??= this.getCurrentInput(true)
    const prompt = this.inputBeforeTyping
    return !promptEnding.test(rendered) && !(promptEnding.test(prompt || '') && rendered.startsWith(prompt))
  },

  /**
   * Arm or clear the "the user ended this session" latch.
   * @param {boolean} value
   */
  setUserTypeExit (value) {
    this.userTypeExit = !!value
    this.userTypeExitAt = value ? Date.now() : 0
  },

  /**
   * The shell drew a fresh prompt, so nothing exited - an earlier `exit` only
   * left a nested shell. Clears the latch so the next real disconnect keeps
   * the tab (see `exitCloseWindow`).
   */
  clearUserTypeExit () {
    this.setUserTypeExit(false)
  },

  /**
   * Whether a socket close right now is explained by the user typing
   * exit/logout. Anything later is a plain disconnect.
   * @returns {boolean}
   */
  isUserTypeExit () {
    return this.userTypeExit === true &&
      Date.now() - this.userTypeExitAt <= exitCloseWindow
  },

  /**
   * Drop the composed line: a new session starts empty.
   */
  resetTypedLine () {
    this.typedLine = emptyTypedLine()
    this.inputBeforeTyping = undefined
  },

  /**
   * Track the composed line from the keystrokes and remember whether the
   * submitted one ends the session. The composed line is also the source for
   * history and suggestions whenever it proves itself (`getTypedInput`); the
   * rendered buffer (`getCurrentInput`) stays as the fallback for lines that
   * do not.
   */
  handleInputEvent (d) {
    if (this.isAlternateScreen()) return
    const line = this.typedLine || emptyTypedLine()
    // Ctrl+D on an empty line is EOF, which ends the shell like `exit`. Typed
    // anywhere else it is delete-char, so only an empty line counts.
    if (d === '\x04') {
      this.setUserTypeExit(line.trusted === true && !line.text.trim() && this.isCommandInput())
      return
    }
    // Handle Enter - add command to history
    if (d === '\r' || d === '\n') {
      if (!this.isCommandInput()) {
        this.resetTypedLine()
        return
      }
      const currentCmd = this.getEchoedInput()
      // Exit commands record even with shell integration active: the shell's
      // 633;E frame for `exit` rides its final output burst, and the
      // session-end teardown disposes the terminal before xterm's async
      // parser reaches that frame, so the frame can be discarded unprocessed.
      // The keystroke line already proves the command here, so record it;
      // the exit latch armed right below makes the frame path (term-init.js)
      // skip the same execution if the frame does arrive late.
      if (currentCmd && currentCmd.trim() && (
        this.shouldUseManualHistory() || isExitCommandLine(line)
      )) {
        // Synchronous path: the terminal that received Enter is the source
        // session, so attribute it via this.props.tab.id (same pattern as
        // recordQuickCommandInput below).
        window.store.addCmdHistory(currentCmd.trim(), this.props.tab.id)
      }
      // The submitted line, taken from the keystrokes themselves: the rendered
      // row can not be parsed on network gear (see `typed-line.js`), and the
      // device's own wording is not evidence either. Recomputed on every
      // submitted line rather than only ever set: an `exit` that did not
      // actually end the session must not silence the next real disconnect.
      this.setUserTypeExit(isExitCommandLine(line))
      this.resetTypedLine()
      this.closeSuggestions()
      return
    }
    if (d === '\x03' || d === '\x15') {
      this.inputBeforeTyping = undefined
    } else if ((this.inputBeforeTyping === undefined || (line.trusted && !line.text)) && this.isSuggestionTriggerInput(d)) {
      const rendered = this.getCurrentInput(true)
      if (!this.isCommandInput(rendered)) return
      this.inputBeforeTyping = rendered
    }
    this.typedLine = applyTypedInput(line, d)
  },

  /**
   * Characters the shortcut handler sends itself (currently Backspace): it
   * returns false from the custom key event handler, so xterm drops the event
   * and onData never sees it. Feed them through the same pipeline as an
   * ordinary keystroke - typed line tracking plus the debounced suggestion
   * refresh - or the composed line keeps the deleted character and every
   * later query matches stale text. The handler already records these chars
   * for quick command recording, so this must not record again.
   * @param {string} d
   */
  onInterceptedInput (d) {
    if (!d || this.sendingBatchInput) return
    this.handleInputEvent(d)
    const suggestions = refsStatic.get('terminal-suggestions')
    if (suggestions?.state?.passwordMode) return
    if (this.canShowSuggestions() && !this.isAlternateScreen()) {
      if (this.shouldRefreshCommandSuggestions(d, suggestions)) {
        this._debouncedOpenSuggestions()
      } else {
        this.waitingForInputEcho = false
        this._openSuggestionsDebounced?.cancel()
      }
    } else {
      this.closeSuggestions()
    }
  },

  isSuggestionTriggerInput (d) {
    if (!d || d === '\r' || d === '\n' || d === '\t' || d.includes('\x1b')) {
      return false
    }
    return [...d].some(ch => ch >= ' ' && ch !== '\x7f')
  },

  isSuggestionEditInput (d) {
    return d === '\x7f' || d === '\b'
  },

  shouldRefreshCommandSuggestions (d, suggestions) {
    if (this.isSuggestionTriggerInput(d)) return true
    return suggestions?.state?.showSuggestions && this.isSuggestionEditInput(d)
  },

  onData (d) {
    if (this.sendingBatchInput) return
    this.handleInputEvent(d)
    if (window.store.qmRecording) {
      window.store.recordQuickCommandInput(this.props.tab.id, d)
    }
    // Skip normal suggestion logic when in password mode
    const suggestions = refsStatic.get('terminal-suggestions')
    if (suggestions?.state?.passwordMode) {
      if (d === '\r' || d === '\n') {
        this.closeSuggestions()
      }
      return
    }
    if (this.canShowSuggestions() && !this.isAlternateScreen()) {
      if (d === '\r' || d === '\n') {
        this.closeSuggestions()
        return
      }
      // WindTerm-like behavior: automatic command suggestions are opened or
      // refreshed only by fresh editable input. Cursor keys, Tab completion,
      // function keys and other escape sequences belong to the shell/terminal
      // program; after Esc closes the picker, walking shell history with
      // Up/Down must not re-open it from the echoed buffer line.
      if (!this.shouldRefreshCommandSuggestions(d, suggestions)) {
        this.waitingForInputEcho = false
        this._openSuggestionsDebounced?.cancel()
        return
      }
      // Debounce the suggestion opening to avoid expensive work
      // (buffer read + getBoundingClientRect + React re-render) on every keystroke
      this._debouncedOpenSuggestions()
    } else {
      this.closeSuggestions()
    }
  },

  /**
   * Called by AttachAddonCustom after data is written to the terminal buffer.
   * This fires after server echo arrives, so getCurrentInput() reflects the
   * latest state. We trigger a debounced suggestion refresh so the dropdown
   * updates correctly after backspace, delete, and other edits that rely on
   * server-side echo to update the buffer.
   */
  onTerminalWrite () {
    if (!this.canShowSuggestions()) {
      return
    }
    const suggestions = refsStatic.get('terminal-suggestions')
    if (suggestions?.state?.passwordMode) return
    if (this.isAlternateScreen()) {
      this.waitingForInputEcho = false
      this._openSuggestionsDebounced?.cancel()
      if (suggestions?.state?.showSuggestions) this.closeSuggestions()
      return
    }
    if (this.waitingForInputEcho || suggestions?.state?.showSuggestions) {
      this._debouncedOpenSuggestions()
    }
  },

  // One debounced runner per terminal, so a keystroke does not trigger a
  // buffer read + layout + re-render for every character.
  _debouncedOpenSuggestions () {
    if (!this._openSuggestionsDebounced) {
      this._openSuggestionsDebounced = debounce(() => {
        if (!this.canShowSuggestions() || this.isAlternateScreen()) return
        // The password picker owns the dropdown while it is up. This
        // refresh may have been scheduled before it opened - switching tabs
        // feeds the input pipeline an empty event, and the restore opens the
        // picker right as the debounce fires - so the empty-line check
        // below must not close a picker it knows nothing about.
        const suggestions = refsStatic.get('terminal-suggestions')
        if (suggestions?.state?.passwordMode) return
        const input = this.getCommandSuggestionInput()
        if (input === null) {
          this.closeSuggestions()
          return
        }
        const typed = this.getTypedInput()
        const password = this.attachAddon?._passwordPromptDetected
        const data = typed === null ? input : input.endsWith(typed) ? typed : ''
        if (password || !data) {
          this.closeSuggestions()
          this.waitingForInputEcho = Boolean(typed) && !password
          return
        }
        this.waitingForInputEcho = false
        const cursorPos = this.getCursorPosition()
        this.openSuggestions(cursorPos, data)
      }, 80)
    }
    this._openSuggestionsDebounced()
  },

  onPasswordPromptDetected () {
    window.store.notifyTabPasswordPrompt(this.props.tab.id)
    this.showPendingPasswordSuggestions()
  },

  showPendingPasswordSuggestions () {
    if (
      !this.attachAddon?._passwordPromptDetected ||
      this.attachAddon.passwordInputStarted ||
      !this.canShowSuggestions() ||
      this.state.sessionStopped ||
      !this.isElementVisible()
    ) {
      return
    }
    const cursorPos = this.getCursorPosition()
    if (cursorPos) {
      refsStatic
        .get('terminal-suggestions')
        ?.openPasswordSuggestions(cursorPos)
    }
  },

  onPasswordPromptCancelled () {
    window.store.clearTabPasswordPrompt(this.props.tab.id)
    const suggestions = refsStatic.get('terminal-suggestions')
    if (suggestions?.state?.passwordMode) {
      this.closeSuggestions()
    }
  },

  getCmd () {
    return this.cmdAddon.getCurrentCommand()
  },

  getCwd () {
    // Use shell integration CWD if available
    if (this.cmdAddon && this.cmdAddon.hasShellIntegration()) {
      const cwd = this.cmdAddon.getCwd()
      if (cwd) {
        this.setCwd(cwd)
        return cwd
      }
    }
    // Fallback: no longer needed with shell integration
    return ''
  },

  setCwd (cwd) {
    this.props.setCwd(cwd, this.state.id)
  },

  /**
   * Where the shell was started. Shell integration reports the live cwd, but
   * only some shells can (PowerShell, bash/zsh/fish - not cmd), and it arrives
   * one prompt late; a relative path the user ctrl+clicks still has to resolve
   * before that, so this is the base until a live cwd exists.
   */
  setInitialCwd (cwd) {
    this.initialCwd = cwd || ''
  },

  /**
   * Base directory for resolving a local path from terminal output: the live
   * shell cwd when shell integration gives us one, else the start directory.
   */
  getLinkCwd () {
    const live = this.cmdAddon?.getCwd()
    if (live) {
      return live
    }
    return this.initialCwd || ''
  },

  shouldUseManualHistory () {
    if (!this.cmdAddon?.hasCommandTracking()) return true
    // A command like su can open an uninstrumented shell while the parent
    // is still running. Only accept an echoed line at a new shell prompt.
    // The parent's D/A/B frames restore normal tracking without a timeout.
    const prompt = this.inputBeforeTyping
    return !!(this.cmdAddon.awaitingShellPrompt && prompt &&
      promptEnding.test(prompt) && this.getCurrentInput(true).startsWith(prompt))
  },

  parse (rawText) {
    let result = ''
    const len = rawText.length
    for (let i = 0; i < len; i++) {
      if (rawText[i] === '\b') {
        result = result.slice(0, -1)
      } else {
        result += rawText[i]
      }
    }
    return result
  }
}
