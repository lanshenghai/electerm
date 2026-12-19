import { Component } from 'manate/react/class-components'
import { refsStatic, refs } from '../common/ref'
import SuggestionItem from './cmd-item'
import { aiSuggestionsCache } from '../../common/cache'
import { appendMandatoryGuardrails } from '../ai/ai-guardrails'
import { isAIDisabled } from '../../common/ai-feature'
import { matchCommands } from '../../common/cmd-matcher'
import { backspaceSequence } from '../../common/terminal-key-sequences'
import { endsWithBoundary } from './typed-line'
import classnames from 'classnames'
import {
  LoadingOutlined
} from '@ant-design/icons'

export default class TerminalCmdSuggestions extends Component {
  state = {
    cursorPosition: {},
    showSuggestions: false,
    loadingAiSuggestions: false,
    aiSuggestions: [],
    cmdIsDescription: false,
    reverse: false,
    cmd: '',
    passwordMode: false,
    // Keyboard-highlighted row (0 = first visible item)
    selectIndex: 0,
    // Whether the highlight was explicitly moved (arrow keys or pointer)
    // since the list opened; a default highlight must not swallow Enter
    navigated: false
  }

  componentDidMount () {
    refsStatic.add('terminal-suggestions', this)
  }

  componentDidUpdate (prevProps, prevState) {
    if (
      this.state.showSuggestions &&
      prevState.selectIndex !== this.state.selectIndex
    ) {
      this.scrollSelectedIntoView()
    }
    const { activeTabId } = this.props
    if (prevProps.activeTabId === activeTabId) return
    if (this.state.showSuggestions) this.closeSuggestions()

    // Wait for the destination pane to be visible and the activating click
    // to finish before positioning the picker and listening for outside clicks.
    window.cancelAnimationFrame(this.restorePickerFrame)
    this.restorePickerFrame = window.requestAnimationFrame(() => {
      refs.get('term-' + activeTabId)?.showPendingPasswordSuggestions()
    })
  }

  componentWillUnmount () {
    window.cancelAnimationFrame(this.restorePickerFrame)
    refsStatic.remove('terminal-suggestions')
  }

  parseAiSuggestions = (aiResponse) => {
    try {
      return JSON.parse(aiResponse.response).map(d => {
        return {
          command: d,
          type: 'AI'
        }
      })
    } catch (e) {
      console.log('parseAiSuggestions error:', e)
      return []
    }
  }

  getAiSuggestions = async (event) => {
    event.stopPropagation()
    const { cmd } = this.state
    if (window.store.aiConfigMissing()) {
      window.store.toggleAIConfig()
      return
    }
    this.setState({
      loadingAiSuggestions: true
    })
    const config = window.store.activeAIConfig
    const prompt = `give me max 5 command suggestions for user input: "${cmd}", return pure json format result only, no extra words, no markdown format, follow this format: ["command1","command2"...]`
    const cacheKey = JSON.stringify([config.id, config.modelAI, cmd])
    const cached = aiSuggestionsCache.get(cacheKey)
    if (cached) {
      this.setState({
        loadingAiSuggestions: false,
        aiSuggestions: cached
      })
      return
    }

    const aiResponse = await window.pre.runGlobalAsync(
      'AIchat',
      prompt,
      config.modelAI,
      appendMandatoryGuardrails(config.roleAI),
      config.baseURLAI,
      config.apiPathAI,
      config.apiKeyAI,
      config.proxyAI,
      false,
      config.authHeaderNameAI
    ).catch(
      window.store.onError
    )
    if (cmd !== this.state.cmd) {
      this.setState({
        loadingAiSuggestions: false
      })
      return
    }
    if (aiResponse && aiResponse.error) {
      this.setState({
        loadingAiSuggestions: false
      })
      return window.store.onError(
        new Error(aiResponse.error)
      )
    }
    const aiSuggestions = this.parseAiSuggestions(aiResponse)
    if (aiSuggestions.length) {
      aiSuggestionsCache.set(cacheKey, aiSuggestions)
    }
    this.setState({
      loadingAiSuggestions: false,
      aiSuggestions
    })
  }

  openSuggestions = (cursorPosition, cmd) => {
    if (this.state.passwordMode) {
      return
    }
    if (!this.state.showSuggestions) {
      document.addEventListener('click', this.handleClickOutside)
      // Capture phase: the list has to see the navigation keys before
      // xterm's own textarea handler consumes them and forwards them to
      // the pty. The same `true` flag must be passed on removal.
      document.addEventListener('keydown', this.handleKeyDown, true)
    }

    const {
      left,
      top,
      cellHeight
    } = cursorPosition
    const w = window.innerWidth
    const h = window.innerHeight

    const position = {}
    const reverse = top > h / 2

    // Use right position if close to right edge
    if (left > w / 2) {
      position.right = w - left
    } else {
      position.left = left
    }

    // Use bottom position if close to bottom edge
    if (reverse) {
      position.bottom = h - top + cellHeight * 1.5
    } else {
      position.top = top + cellHeight
    }
    this._suggestionsCache = null
    this.setState(prev => ({
      showSuggestions: true,
      cursorPosition: position,
      cmd,
      reverse,
      passwordMode: false,
      // A new query re-ranks the list, so the keyboard highlight starts at
      // the first item again; a refresh that only repositions (late echo,
      // resize) keeps the current selection.
      selectIndex: cmd === prev.cmd ? prev.selectIndex : 0,
      // ...and with it the explicit-selection proof: a fresh list carries
      // only a default highlight, which Enter must not act on.
      navigated: cmd === prev.cmd ? prev.navigated : false
    }))
  }

  openPasswordSuggestions = (cursorPosition) => {
    if (!this.state.showSuggestions) {
      document.addEventListener('click', this.handleClickOutside)
      // Capture phase: the list has to see the navigation keys before
      // xterm's own textarea handler consumes them and forwards them to
      // the pty. The same `true` flag must be passed on removal.
      document.addEventListener('keydown', this.handleKeyDown, true)
    }

    const {
      left,
      top,
      cellHeight
    } = cursorPosition
    const w = window.innerWidth
    const h = window.innerHeight

    const position = {}
    const reverse = top > h / 2

    if (left > w / 2) {
      position.right = w - left
    } else {
      position.left = left
    }

    if (reverse) {
      position.bottom = h - top + cellHeight * 1.5
    } else {
      position.top = top + cellHeight
    }
    this.setState({
      showSuggestions: true,
      cursorPosition: position,
      cmd: '',
      reverse,
      passwordMode: true,
      selectIndex: 0
    })
  }

  closeSuggestions = () => {
    document.removeEventListener('click', this.handleClickOutside)
    document.removeEventListener('keydown', this.handleKeyDown, true)
    const {
      aiSuggestions
    } = this.state
    if (aiSuggestions.length) {
      aiSuggestions.forEach(item => {
        window.store.addCmdHistory(item.command, 'aiCmdHistory')
      })
    }
    this._suggestionsCache = null
    this.setState({
      showSuggestions: false,
      aiSuggestions: [],
      passwordMode: false,
      selectIndex: 0,
      navigated: false
    })
  }

  handleClickOutside = (event) => {
    const suggestionElement = document.querySelector('.terminal-suggestions-wrap')
    if (suggestionElement && !suggestionElement.contains(event.target)) {
      this.closeSuggestions()
    }
  }

  handleKeyDown = (event) => {
    // While an IME composition is in flight, Enter/arrows belong to the
    // input method (candidate confirm, inline prediction) - never steal
    // them from it.
    if (event.isComposing) return
    if (event.key === 'Escape') {
      // Swallow the key: xterm would otherwise forward `\x1b` to the pty,
      // and the echoed input event marks the typed line untrusted and
      // re-triggers the debounced open - on bash/zsh/network gear the
      // rendered line still carries the text, so the list pops back up
      // ~80ms after Esc. Route through the terminal's own close so an
      // open still pending on the debounce is cancelled as well.
      event.preventDefault()
      event.stopPropagation()
      const { activeTabId } = window.store
      const terminal = refs.get('term-' + activeTabId)
      if (terminal?.closeSuggestions) {
        terminal.closeSuggestions()
      } else {
        this.closeSuggestions()
      }
      return
    }
    const passwordMode = this.state.passwordMode
    // The key handler must rank against the list actually on screen: in
    // password mode that is the stored-password list, not the command list.
    const suggestions = passwordMode
      ? this.getPasswordSuggestions()
      : this.getSuggestions()
    if (!suggestions.length) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      // While the list is open it owns the arrow keys: letting them through
      // would walk the shell history at the same time as moving the
      // highlight. Clamped at both ends, no wrap-around.
      event.preventDefault()
      event.stopPropagation()
      const max = suggestions.length - 1
      this.setState({
        selectIndex: event.key === 'ArrowDown'
          ? Math.min(this.state.selectIndex + 1, max)
          : Math.max(this.state.selectIndex - 1, 0),
        // Moving the highlight is an explicit selection: Enter will act on it
        navigated: true
      })
      return
    }
    if (event.key === 'Enter') {
      const item = suggestions[Math.min(this.state.selectIndex, suggestions.length - 1)]
      if (!item) return
      if (!passwordMode) {
        // Nothing was explicitly selected - no arrows, no hover - so the
        // highlight is just the default first row. Enter belongs to the
        // shell: run the typed line as it is. Accepting the suggestion is
        // what arrow-then-Enter (or a click) is for. The dropdown closes
        // through the normal '\r' path in the suggestions mixin.
        if (!this.state.navigated) return
        const terminal = refs.get('term-' + window.store.activeTabId)
        // Prefer the keystroke line when it proves itself: on network gear
        // the rendered row carries an unstripped device prompt (`<HOST>exit`),
        // so equality against the buffer never matches and this Enter used to
        // fall through to a backspace rewrite that executed nothing.
        const typed = terminal?.getTypedInput?.() ?? null
        const currentInput = typed !== null ? typed : (terminal?.getCurrentInput?.() || '')
        // The highlighted command is already the whole input line, so
        // there is nothing left to insert: this Enter belongs to the
        // shell - let it run the command (the dropdown then closes
        // through the normal '\r' path in the suggestions mixin).
        if (item.command === currentInput) return
        // Untrusted line: the buffer read is all there is and may carry an
        // unstripped prompt. Recognize "the line already ends with the
        // highlighted command" at a word or prompt boundary; the boundary
        // check keeps `myexit` from matching the suggestion `exit`.
        if (typed === null && endsWithBoundary(currentInput, item.command)) return
      }
      // Password mode sends password + Enter on select, same as a mouse
      // click on the row, so the highlighted password is what gets sent.
      event.preventDefault()
      event.stopPropagation()
      this.handleSelect(item)
    }
  }

  handleHover = (index) => {
    // Keep the keyboard highlight on whatever the pointer is over, so
    // Enter always acts on the item the user is looking at. Pointing at
    // a row counts as an explicit selection, same as the arrow keys.
    this.setState({ selectIndex: index, navigated: true })
  }

  scrollSelectedIntoView = () => {
    const list = document.querySelector('.terminal-suggestions-list')
    list?.children?.[this.state.selectIndex]?.scrollIntoView?.({ block: 'nearest' })
  }

  handleDelete = (item) => {
    window.store.deleteCmdHistory(item.command)
  }

  handleSelect = (item) => {
    const { activeTabId } = window.store
    const terminal = refs.get('term-' + activeTabId)
    if (!terminal) {
      console.log('No active terminal found')
      this.closeSuggestions()
      return
    }

    if (item.type === 'PW') {
      try {
        // Send password + Enter directly, no backspace needed
        terminal.attachAddon._sendData(item.command + '\r')
      } catch (e) {
        console.error('Failed to send password:', e)
      }
      terminal.term.focus()
      this.closeSuggestions()
      return
    }

    const { command } = item
    // Read the current input directly to avoid stale state (onData fires
    // before echo, so this.state.cmd may lag behind). Prefer the keystroke
    // line when it proves itself: on network gear the buffer row carries the
    // device prompt, and a backspace count taken from it would eat the
    // prompt along with the input.
    const typed = terminal.getTypedInput?.() ?? null
    const currentInput = typed !== null ? typed : (terminal.getCurrentInput() || '')
    let txt = ''
    if (currentInput && command.startsWith(currentInput)) {
      txt = command.slice(currentInput.length)
    } else {
      // Fuzzy match: the selected command may only share letters with the
      // input, so rewrite the whole line. Clear it with the same backspace
      // byte this session's backspace key sends (backspaceMode setting),
      // which is guaranteed to delete exactly currentInput characters; a
      // plain '\b' would move the cursor left under bash/zsh readline
      // instead of deleting.
      const backspaceMode = terminal.props.config?.backspaceMode ||
        window.store.config?.backspaceMode
      const pre = backspaceSequence(backspaceMode).repeat(currentInput.length)
      txt = pre + command
    }
    terminal.attachAddon._sendData(txt)
    // The line was just rewritten behind the keystroke tracking's back:
    // drop its proof so history and suggestions fall back to the buffer,
    // which the echo will keep honest.
    terminal.invalidateTypedLine?.()
    terminal.term.focus()
    this.closeSuggestions()
  }

  processCommands = (commands = [], type, uniqueCommands, res) => {
    const { cmd } = this.state
    // Fuzzy match letters (spaces ignored) so "p s" can find
    // "show platform ha-status"; prefix matches still rank first.
    matchCommands(commands, cmd)
      .forEach(command => {
        if (!uniqueCommands.has(command)) {
          uniqueCommands.add(command)
          res.push({
            // Use stable key to avoid React re-mounting items on every render
            id: type + ':' + command,
            command,
            type
          })
        }
      })
  }

  getPasswordSuggestions = () => {
    const bookmarks = window.store.bookmarks || []
    const seen = new Set()
    const res = []
    for (const b of bookmarks) {
      if (b.password && !seen.has(b.password)) {
        seen.add(b.password)
        res.push({
          id: 'PW:' + b.password,
          command: b.password,
          type: 'PW',
          hint: [b.username, [b.host, b.port].filter(Boolean).join(':')].filter(Boolean).join('@')
        })
      }
    }
    return this.state.reverse ? res.reverse() : res
  }

  _suggestionsCache = null
  _suggestionsCacheKey = ''

  getSuggestions = () => {
    // Memoize: only recompute when cmd, reverse, aiSuggestions, or props change
    const { cmd, reverse, aiSuggestions } = this.state
    const { suggestions } = this.props
    const cacheKey = cmd + '|' + reverse + '|' + (aiSuggestions?.length || 0) + '|' + (suggestions?.history?.length || 0) + '|' + (suggestions?.batch?.length || 0) + '|' + (suggestions?.quick?.length || 0)
    if (this._suggestionsCache && this._suggestionsCacheKey === cacheKey) {
      return this._suggestionsCache
    }
    const uniqueCommands = new Set()
    const {
      history = [],
      batch = [],
      quick = []
    } = suggestions || {}
    const res = []
    aiSuggestions
      .forEach(item => {
        if (!uniqueCommands.has(item.command)) {
          uniqueCommands.add(item.command)
        }
        res.push({
          id: 'AI:' + item.command,
          ...item
        })
      })
    this.processCommands(history, 'H', uniqueCommands, res)
    this.processCommands(batch, 'B', uniqueCommands, res)
    this.processCommands(quick, 'Q', uniqueCommands, res)
    const finalRes = reverse ? res.reverse() : res
    this._suggestionsCache = finalRes
    this._suggestionsCacheKey = cacheKey
    return finalRes
  }

  renderAIIcon () {
    const e = window.translate
    const {
      loadingAiSuggestions
    } = this.state
    if (loadingAiSuggestions) {
      return (
        <>
          <LoadingOutlined /> {e('getAiSuggestions')}
        </>
      )
    }
    const aiProps = {
      onClick: this.getAiSuggestions,
      className: 'pointer'
    }
    return (
      <div {...aiProps}>
        {e('getAiSuggestions')}
      </div>
    )
  }

  renderSticky (pos) {
    const {
      reverse
    } = this.state
    if (isAIDisabled()) {
      return null
    }
    if (
      (pos === 'top' && !reverse) ||
      (pos === 'bottom' && reverse)
    ) {
      return null
    }
    return (
      <div className='terminal-suggestions-sticky'>
        {this.renderAIIcon()}
      </div>
    )
  }

  render () {
    const { showSuggestions, cursorPosition, reverse, passwordMode } = this.state
    if (!showSuggestions) {
      return null
    }
    const suggestions = passwordMode
      ? this.getPasswordSuggestions()
      : this.getSuggestions()
    // The list can shrink while the highlight sits past its end (query
    // changed between renders); clamp so the highlight never points past
    // the last row, and an empty list selects nothing.
    const selectIndex = Math.min(
      this.state.selectIndex,
      Math.max(suggestions.length - 1, 0)
    )
    // The selected look belongs to an explicit selection only (arrow keys
    // or the pointer): a freshly opened list keeps the first row as a
    // plain default highlight, because Enter runs the typed line as it is
    // and wearing the selected look would claim it completes to that row.
    // Password mode is the exception - Enter always sends the highlighted
    // password, so its default row is a real selection.
    const highlightIndex = passwordMode || this.state.navigated
      ? selectIndex
      : -1
    const cls = classnames('terminal-suggestions-wrap', {
      reverse
    })
    return (
      <div className={cls} style={cursorPosition}>
        {!passwordMode && this.renderSticky('top')}
        <div className='terminal-suggestions-list'>
          {
            suggestions.map((item, index) => {
              return (
                <SuggestionItem
                  key={item.id}
                  item={item}
                  index={index}
                  selected={index === highlightIndex}
                  onSelect={this.handleSelect}
                  onHover={this.handleHover}
                  onDelete={this.handleDelete}
                />
              )
            })
          }
        </div>
        {!passwordMode && this.renderSticky('bottom')}
      </div>
    )
  }
}
