/**
 * bookmark select
 */

import { useState } from 'react'
import { auto } from 'manate/react'
import TreeList from '../tree-list/tree-list'
import BookmarkTreeSelect from '../bookmark-form/tree-select'
import getInitItem from '../../common/init-setting-item'
import { settingMap } from '../../common/constants'

export default auto(function BookmarkSelect (props) {
  const { store, from, autoFocus } = props
  const [activeItemId, setActiveItemId] = useState('')
  const [bulkEdit, setBulkEdit] = useState(false)
  const {
    listStyle,
    openedSideBar,
    leftSidePanelWidth,
    expandedKeys,
    bookmarks,
    bookmarksMap,
    initLoadingData
  } = store
  if (from === 'sidebar' && openedSideBar !== 'bookmarks') {
    return null
  }
  const openBookmark = (item) => {
    // A pinned (docked) panel stays open; anything else — including mobile,
    // where pinning is not a reachable mode — dismisses on selection.
    if (!(store.pinned && !store.isMobile)) {
      store.setOpenedSideBar('')
    }
    store.openBookmarks([item.id], props.panel)
    // used by the system menu submenu, which has to dismiss its popover
    if (props.onClose) {
      props.onClose()
    }
  }
  const editBookmark = (item) => {
    const matchesBookmark = tab => tab.from === settingMap.bookmarks && tab.srcId === item.id
    const tab = store.tabs.find(tab => tab.id === store.activeTabId && matchesBookmark(tab)) ||
      store.tabs.find(matchesBookmark)
    if (!(store.pinned && !store.isMobile)) {
      store.setOpenedSideBar('')
    }
    const activeTab = store.tabs.find(tab => tab.id === store.activeTabId)
    store.openBookmarkEditPanel(item, tab?.id || activeTab?.id || store.tabs[0]?.id || '')
  }

  // doubleClickToOpenBookmark: a single click only marks the row, the session
  // opens on a double click. Touch devices have no double click, so the setting
  // is ignored there. This is the sidebar list only — the settings bookmarks tab
  // keeps selecting for editing on a single click.
  const openOnDoubleClick = !!store.config.doubleClickToOpenBookmark &&
    !store.isTouchDevice
  const base = {
    bookmarks: bookmarks || [],
    type: 'bookmarks',
    activeItemId: openOnDoubleClick ? activeItemId : undefined,
    onClickItem: openOnDoubleClick
      ? item => setActiveItemId(item.id)
      : openBookmark,
    onDoubleClickItem: openOnDoubleClick ? openBookmark : undefined,
    panel: props.panel,
    listStyle,
    staticList: true
  }
  const propsTree = {
    ...base,
    shouldConfirmDel: true,
    onEditBookmark: from === 'sidebar' ? editBookmark : undefined,
    onNewBookmark: from === 'sidebar' ? () => editBookmark(getInitItem([], settingMap.bookmarks)) : undefined,
    onBulkEdit: from === 'sidebar' ? () => setBulkEdit(true) : undefined,
    showBookmarkToolbar: from === 'sidebar',
    onOpenBookmarks: props.onOpenBookmarks,
    bookmarksMap,
    bookmarkGroups: store.getBookmarkGroupsTotal(),
    expandedKeys,
    leftSidePanelWidth,
    bookmarkGroupTree: store.bookmarkGroupTree,
    autoFocus,
    initLoadingData
  }
  if (bulkEdit) {
    return <BookmarkTreeSelect {...propsTree} onClose={() => setBulkEdit(false)} />
  }
  return (
    <TreeList
      {...propsTree}
    />
  )
})
