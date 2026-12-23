/**
 * Shown when a bookmark is opened while a session from that bookmark is
 * already open: jump to one of the open sessions, or open a new one.
 *
 * Dismissing the dialog (cancel, Esc, the close button or the mask) does
 * nothing — no session is opened and no tab is touched.
 */

import Modal from './modal.jsx'
import { createTabTitle } from '../../common/create-title.jsx'
import './bookmark-session-prompt.styl'

const e = window.translate

export function promptBookmarkSession ({ tabs, onJump, onOpenNew }) {
  const dialog = Modal.confirm({
    title: e('session already open'),
    okText: e('open new session'),
    cancelText: e('cancel'),
    onOk: onOpenNew,
    content: (
      <div className='bookmark-session-prompt'>
        <p className='bookmark-session-prompt-tip'>
          {e('jump to an existing session or open a new one')}
        </p>
        <div className='bookmark-session-prompt-list'>
          {tabs.map(tab => {
            // Same convention as the session list: number the rows so sessions
            // of the same bookmark stay distinguishable.
            const label = window.store.config?.disableTabIndex
              ? createTabTitle(tab)
              : `${tab.tabCount}. ${createTabTitle(tab)}`
            return (
              <button
                type='button'
                key={tab.id}
                className='bookmark-session-prompt-row'
                title={label}
                onClick={() => {
                  dialog.destroy()
                  onJump(tab)
                }}
              >
                {label}
              </button>
            )
          })}
        </div>
      </div>
    )
  })
  return dialog
}

export default promptBookmarkSession
