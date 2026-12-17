import { memo, useEffect } from 'react'
import { Button } from 'antd'
import {
  ReloadOutlined,
  CloseOutlined,
  DisconnectOutlined
} from '@ant-design/icons'

const e = window.translate

/**
 * Shown over a dead terminal pane as a compact corner marker (MobaXterm/WindTerm
 * style): pinned to the bottom-right of the pane instead of covering its middle,
 * so the session history underneath stays readable. Deliberately a DOM overlay
 * and not `term.write()`: anything written into the buffer is captured by
 * `socketMixin.getReloadState()` (serializeAddon + alternate-buffer snapshot)
 * and replayed into the *next* session after a restart, and it would also land
 * in the terminal log file and in copy selections.
 *
 * It only offers actions that already act on a dead session - reload (which
 * restarts it) and close - as small icon buttons, with each shortcut in the
 * button's tooltip, so the keyboard path stays discoverable without anything
 * new to learn and without new locale strings (`socketCloseTip`, `retry`,
 * `reload` and `close` all ship with electerm-locales). Both states share the
 * component, so a user with auto reconnect on sees the countdown appended to
 * the marker text instead of a second element.
 *
 * `stopped` covers a session that never came up as well as one that died, so a
 * failed connection gets the same two ways out. `terminal-error-handle.jsx`
 * renders alongside it in that case and keeps the message: this marker sits in
 * the bottom-right corner and that alert is pinned to the top of the pane, so
 * neither hides the other.
 */
export default memo(function SessionStatusOverlay ({
  active,
  terminalInput,
  stopped,
  countdown,
  reloadLabel = e('reload'),
  reloadShortcut,
  closeShortcut,
  onReload,
  onClose
}) {
  const reconnecting = countdown !== null && countdown !== undefined
  const visible = stopped || reconnecting
  useEffect(() => {
    if (!active || !visible) return

    // A failed start can leave focus on body. After a disconnect, it can
    // still be on this pane's xterm textarea, which handles keys at target.
    const onKeyDown = event => {
      if (event.key !== 'Enter' || event.defaultPrevented || event.isComposing ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          (event.target !== document.body && event.target !== terminalInput)) return
      const dialogs = document.querySelectorAll('.custom-modal-wrap, [aria-modal="true"]')
      if (Array.from(dialogs).some(dialog => dialog.getClientRects().length)) return

      event.preventDefault()
      event.stopPropagation()
      if (!event.repeat) onReload()
    }
    document.body.addEventListener('keydown', onKeyDown, true)
    return () => document.body.removeEventListener('keydown', onKeyDown, true)
  }, [active, visible, terminalInput, onReload])
  if (!visible) return null

  const reloadKeys = [reloadShortcut, 'Enter'].filter(Boolean).join(' / ')
  const reloadTitle = `${reloadLabel} (${reloadKeys})`
  const closeTitle = `${e('close')} (${closeShortcut})`
  // The click must not reach `session.jsx`'s handleClick, which does
  // `store.activeTabId = this.props.tab.id`. It fires after this handler, so it
  // would point activeTabId back at the tab we are in the middle of replacing
  // (reload) or removing (close) - leaving it naming a tab that no longer
  // exists. The keyboard shortcuts never had this problem: no click, no bubble.
  const stop = fn => event => {
    event.stopPropagation()
    fn()
  }
  return (
    <div className='terminal-session-stopped'>
      <DisconnectOutlined className='terminal-session-marker-icon' />
      <span className='terminal-session-marker-text'>
        {e('socketCloseTip')}
        {reconnecting && ` · ${e('retry')} ${countdown}s`}
      </span>
      <Button
        size='small'
        type='text'
        icon={<ReloadOutlined />}
        title={reloadTitle}
        aria-label={reloadTitle}
        onClick={stop(onReload)}
      />
      <Button
        size='small'
        type='text'
        icon={<CloseOutlined />}
        title={closeTitle}
        aria-label={closeTitle}
        onClick={stop(onClose)}
      />
    </div>
  )
})
