/**
 * bookmark
 */

import uid from '../common/uid.js'
import { publishWidgetEvent } from '../common/widget-tab-events.js'

function openBookmarkTab (bookmarkId, panel) {
  const { store } = window
  const tabId = store.onSelectBookmark(bookmarkId)
  if (typeof tabId === 'string') {
    publishWidgetEvent('bookmarkOpen', { bookmarkId, tabId, panel })
  }
  return tabId
}

// The prompt is a browser-only JSX module and this store file is also loaded
// by the node unit tests, so the component is pulled in only when a
// duplicate is actually found. `promptFn` is the seam a test uses to observe
// the prompt without a DOM.
function promptBookmarkOpen (args) {
  return import('../components/common/bookmark-session-prompt.jsx')
    .then(({ promptBookmarkSession }) => promptBookmarkSession(args))
}

export default Store => {
  Store.prototype.handleGetSerials = async function () {
    const { store } = window
    store.loaddingSerials = true
    const res = await window.pre.runGlobalAsync('listSerialPorts')
      .catch(store.onError)
    if (res) {
      store.serials = res
    }
    store.loaddingSerials = false
  }
  Store.prototype.setBookmarks = function (items) {
    return window.store.setItems('bookmarks', items)
  }

  Store.prototype.openBookmarks = function (ids, panel, promptFn = promptBookmarkOpen) {
    const { store } = window
    // Opening one bookmark that already has a session open asks first: jump
    // to one of them, or open another. Bulk opens (a whole category, a multi
    // pick) keep opening everything — a dialog per bookmark would be a storm.
    if (ids.length === 1) {
      const bookmarkId = ids[0]
      const tabs = (store.tabs || []).filter(
        tab => tab.from === 'bookmarks' && tab.srcId === bookmarkId
      )
      if (tabs.length) {
        return promptFn({
          tabs,
          onJump: tab => {
            // same semantics as clicking the tab itself, and as the edit
            // flow's "focus the existing tab"
            store.clickTab(tab.id, tab.batch ?? 0)
            publishWidgetEvent('bookmarkOpen', { bookmarkId, tabId: tab.id, panel })
          },
          onOpenNew: () => openBookmarkTab(bookmarkId, panel)
        })
      }
    }
    for (const bookmarkId of ids) {
      openBookmarkTab(bookmarkId, panel)
    }
  }

  Store.prototype.addSshConfigs = function (items) {
    const { store } = window

    // OpenSSH imports create new bookmarks. The editable preview must not
    // supply either the group membership ID or the database key.
    const bookmarksToAdd = items.map(({ id, _id, ...config }) => {
      return {
        term: 'xterm-256color',
        id: uid(),
        type: 'ssh',
        color: '#0088cc',
        ...config
      }
    })
    const ids = bookmarksToAdd.map(d => d.id)
    let sshConfigGroup = store.bookmarkGroups.find(d => d.id === 'sshConfig')
    if (!sshConfigGroup) {
      sshConfigGroup = {
        id: 'sshConfig',
        title: 'ssh configs',
        bookmarkIds: ids
      }
      store.addBookmarkGroup(sshConfigGroup)
    } else {
      store.editItem('sshConfig', {
        bookmarkIds: [
          ...ids,
          ...(sshConfigGroup.bookmarkIds || [])
        ]
      }, 'bookmarkGroups')
    }
    return store.addItems(bookmarksToAdd, 'bookmarks')
  }
}
