/**
 * CommandTrackerAddon - Tracks the current command in the terminal
 *
 * This addon uses Shell Integration via OSC 633 escape sequences for reliable
 * command tracking. The shell emits special sequences that tell us:
 * - OSC 633 ; A - Prompt started
 * - OSC 633 ; B - Command input started (ready for typing)
 * - OSC 633 ; C - Command execution started (output begins)
 * - OSC 633 ; D ; <exitCode> - Command finished
 * - OSC 633 ; E ; <command> - The command line being executed
 * - OSC 633 ; P ; Cwd=<path> - Current working directory
 *
 * This properly handles:
 * - Command history (arrow up/down)
 * - Tab completion
 * - Paste operations
 * - Shell-side editing (readline, vi-mode)
 * - Multi-line commands
 * - Any custom prompt
 */

export class CommandTrackerAddon {
  constructor () {
    this.terminal = undefined
    this._disposables = []

    // Shell integration state
    this.currentCommand = '' // Command being typed
    this.executedCommand = '' // Last executed command
    this.lastExitCode = null
    this.cwd = ''
    this.powerShellVersion = null
    this.shellIntegrationActive = false
    this.awaitingShellPrompt = false
    // Whether this shell's integration reports the executed command line via
    // OSC 633;E. Static per shell type, set by the startup queue once the
    // shell is detected (commandTrackingShellTypes in shell.js). Default
    // false: until told otherwise — and whenever no 633;A frame ever arrives —
    // the manual Enter path is the one recording history.
    this.commandTrackingSupported = false

    // Event callbacks for shell integration events
    this._onCommandExecuted = null // Called when OSC 633;E is received
    this._onCwdChanged = null // Called when OSC 633;P;Cwd= is received
    // Multi-subscriber "a fresh prompt was drawn" signal. Used to pace
    // scripted input: OSC 633;A means the previous command has finished and
    // the shell is ready for the next one.
    this._promptListeners = new Set()
  }

  /**
   * Subscribe to "prompt started" (OSC 633;A).
   * @param {function} callback
   * @returns {function} unsubscribe
   */
  onPrompt (callback) {
    if (typeof callback !== 'function') {
      return () => {}
    }
    this._promptListeners.add(callback)
    return () => {
      this._promptListeners.delete(callback)
    }
  }

  /**
   * Register callback for when a command is executed (received via OSC 633;E)
   * @param {function} callback - Called with (command: string)
   */
  onCommandExecuted (callback) {
    this._onCommandExecuted = callback
  }

  /**
   * Register callback for when CWD changes (received via OSC 633;P;Cwd=)
   * @param {function} callback - Called with (cwd: string)
   */
  onCwdChanged (callback) {
    this._onCwdChanged = callback
  }

  activate (terminal) {
    this.terminal = terminal

    // Register OSC 633 handler for shell integration
    // OSC 633 is the VS Code / modern terminal shell integration protocol
    if (terminal.parser && terminal.parser.registerOscHandler) {
      const oscHandler = terminal.parser.registerOscHandler(633, (data) => {
        return this._handleOsc633(data)
      })
      this._disposables.push(oscHandler)
    }
  }

  // An OSC A marks the start of a prompt, so capture its text after xterm
  // has parsed the rest of the write. OSC B gives an exact end immediately.
  // A marker follows the row when scrollback is trimmed.
  trackPrompt (atEnd) {
    this.awaitingShellPrompt = false
    this.clearPrompt()
    const term = this.terminal
    const marker = term?.registerMarker?.()
    if (!marker) return
    this.promptMarker = marker
    const capture = () => {
      const buf = term.buffer.active
      const sameRow = buf.baseY + buf.cursorY === marker.line
      const text = sameRow && buf.getLine(marker.line)?.translateToString(true, 0, buf.cursorX).trimEnd()
      // PowerShell emits OSC A before returning the prompt text. ConPTY can
      // deliver those in separate writes. Stop as soon as the prompt appears.
      if (!atEnd && sameRow && !text) return
      this.promptParsed?.dispose()
      this.promptParsed = null
      if (!sameRow) return
      this.promptColumn = buf.cursorX
      this.promptText = text
    }
    if (atEnd) capture()
    else this.promptParsed = term.onWriteParsed?.(capture)
  }

  clearPrompt () {
    this.promptParsed?.dispose()
    this.promptMarker?.dispose()
    this.promptParsed = null
    this.promptMarker = null
    this.promptText = ''
  }

  isAtTrackedPrompt (text) {
    const buf = this.terminal?.buffer.active
    return !!text && this.promptText === text && this.promptColumn === buf?.cursorX &&
      this.promptMarker?.line === buf.baseY + buf.cursorY
  }

  getTrackedPromptInput () {
    const buf = this.terminal?.buffer.active
    const promptRow = this.promptMarker?.line
    if (buf?.type !== 'normal' || !this.promptText || promptRow == null || promptRow < 0) return null

    const cursorRow = buf.baseY + buf.cursorY
    let row = cursorRow
    let column = buf.cursorX
    let input = ''
    // A long input can wrap onto rows after the prompt. An explicit newline
    // starts a different logical line, even if its text resembles a prompt.
    while (row > promptRow) {
      const line = buf.getLine(row)
      if (!line?.isWrapped) return null
      input = line.translateToString(false, 0, column) + input
      row--
      column = this.terminal.cols
    }

    const line = buf.getLine(promptRow)
    if (row !== promptRow || column < this.promptColumn ||
        line?.translateToString(true, 0, this.promptColumn).trimEnd() !== this.promptText) return null

    return line.translateToString(false, this.promptColumn, column) + input
  }

  dispose () {
    this.clearPrompt()
    this.terminal = null
    this._promptListeners.clear()
    this._onCommandExecuted = null
    this._onCwdChanged = null
    if (this._disposables) {
      this._disposables.forEach(d => d.dispose())
      this._disposables.length = 0
    }
  }

  /**
   * Handle OSC 633 shell integration sequences
   * @param {string} data - The OSC data after "633;"
   * @returns {boolean} Whether the sequence was handled
   */
  _handleOsc633 (data) {
    if (!data) return false

    // Parse the sequence: first char is the command type
    const command = data.charAt(0)
    const args = data.length > 1 ? data.substring(2) : '' // Skip "X;" part

    switch (command) {
      case 'A': { // Prompt started — the previous command is done
        this.trackPrompt(false)
        this.shellIntegrationActive = true
        // Reset current command when new prompt appears
        this.currentCommand = ''
        for (const cb of this._promptListeners) {
          try {
            cb()
          } catch (e) {
            console.error('[CommandTracker] prompt listener failed', e)
          }
        }
        return true
      }

      case 'B': // Command input started (after prompt)
        this.shellIntegrationActive = true
        this.trackPrompt(true)
        return true

      case 'C': // Command execution started
        this.awaitingShellPrompt = true
        this.clearPrompt()
        return true

      case 'D': // Command finished
        this.awaitingShellPrompt = false
        // Parse exit code if provided
        if (args) {
          this.lastExitCode = parseInt(args, 10)
        } else {
          this.lastExitCode = null
        }
        return true

      case 'E': // Command line
        this.awaitingShellPrompt = true
        this.clearPrompt()
        // The actual command being executed
        this.executedCommand = this._deserializeOscValue(args)
        this.currentCommand = this.executedCommand
        // Call the callback if registered
        if (this._onCommandExecuted && this.executedCommand) {
          this._onCommandExecuted(this.executedCommand)
        }
        return true

      case 'P': // Property (e.g., Cwd=<path>)
        this._handleProperty(args)
        return true

      default:
        return false
    }
  }

  /**
   * Handle OSC 633 ; P property sequences
   * @param {string} data - Property data like "Cwd=/path/to/dir"
   */
  _handleProperty (data) {
    const eqIndex = data.indexOf('=')
    if (eqIndex === -1) return

    const key = data.substring(0, eqIndex)
    const value = this._deserializeOscValue(data.substring(eqIndex + 1))

    switch (key) {
      case 'Cwd': {
        const oldCwd = this.cwd
        this.cwd = value
        // Call the callback if registered and CWD actually changed
        if (this._onCwdChanged && oldCwd !== value) {
          this._onCwdChanged(value)
        }
        break
      }
      case 'PowerShellVersion':
        this.powerShellVersion = /^\d{1,5}(?:\.\d{1,10}){1,3}$/.test(value) ? value : null
        break
    }
  }

  /**
   * Deserialize OSC 633 escaped values
   * Handles: \\ -> \, \x3b -> ;
   *
   * Single pass on purpose: two chained regexes cannot tell an escaped
   * backslash from the start of an escape sequence once they are applied one
   * after the other. A Windows cwd like `D:\x86\build` (emitted as
   * `D:\\x86\\build`) was read back as `D:\x86\build` -> `D:V\build`, because
   * the `\x..` pass ran before `\\` was collapsed.
   * @param {string} value - Escaped value
   * @returns {string} Unescaped value
   */
  _deserializeOscValue (value) {
    if (!value) return ''
    let out = ''
    for (let i = 0; i < value.length; i++) {
      const char = value[i]
      if (char !== '\\') {
        out += char
        continue
      }
      const next = value[i + 1]
      if (next === '\\') {
        out += '\\'
        i++
        continue
      }
      const hex = value.substr(i + 2, 2)
      if (next === 'x' && /^[0-9a-fA-F]{2}$/.test(hex)) {
        out += String.fromCharCode(parseInt(hex, 16))
        i += 3
        continue
      }
      out += char
    }
    return out
  }

  /**
   * Get the current command (from shell integration)
   */
  getCurrentCommand () {
    return this.executedCommand || this.currentCommand || ''
  }

  /**
   * Get the last exit code (if available via shell integration)
   */
  getLastExitCode () {
    return this.lastExitCode
  }

  /**
   * Get current working directory (if available via shell integration)
   */
  getCwd () {
    return this.cwd
  }

  /**
   * Check if shell integration is active
   */
  hasShellIntegration () {
    return this.shellIntegrationActive
  }

  /**
   * Mark whether this shell's integration reports the executed command line
   * via OSC 633;E. The bash/zsh/fish scripts hook command execution and emit
   * E for every command; the PowerShell and sh/ash scripts have no command
   * hook and never emit it, so for those the manual Enter path must keep
   * recording history.
   */
  setCommandTrackingSupported (supported) {
    this.commandTrackingSupported = !!supported
  }

  /**
   * Whether executed commands can be relied on to arrive via OSC 633;E: the
   * shell's integration must support it *and* actually be active. The second
   * condition matters when injection failed — no 633;A frame ever arrived —
   * because then E will never come either, and hasCommandTracking() staying
   * false keeps the manual Enter path recording instead of losing history.
   */
  hasCommandTracking () {
    return this.commandTrackingSupported && this.shellIntegrationActive
  }
}
