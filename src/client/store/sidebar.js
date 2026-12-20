/**
 * sidebar
 */

import {
  openedSidebarKey,
  sidebarPinnedKey
} from '../common/constants'
import * as ls from '../common/safe-local-storage'

export default Store => {
  Store.prototype.expandBookmarks = function () {
    const { store } = window
    window.store.expandedKeys = store.getBookmarkGroupsTotal().map(g => g.id)
  }

  Store.prototype.collapseBookmarks = function () {
    const { store } = window
    store.expandedKeys = []
  }

  Store.prototype.openLeftSidePanel = function (field = 'bookmarks') {
    const { store } = window
    if (store.openedSideBar === field) {
      return store.handleCloseSidebar()
    }
    if (!store.isMobile && !store.pinned) {
      ls.setItem(sidebarPinnedKey, 'true')
      store.pinned = true
    }
    store.setOpenedSideBar(field)
  }

  Store.prototype.handlePin = function (pinned) {
    const { store } = window
    const current = !store.pinned
    ls.setItem(sidebarPinnedKey, current + '')
    store.pinned = current
    if (!current) {
      store.setOpenedSideBar('')
    }
  }

  Store.prototype.handleCloseSidebar = function () {
    const { store } = window
    if (store.pinned) {
      ls.setItem(sidebarPinnedKey, 'false')
      store.pinned = false
    }
    store.setOpenedSideBar('')
  }

  Store.prototype.handleSidebarPanelTab = function (tab) {
    window.store.sidebarPanelTab = tab
  }

  Store.prototype.setOpenedSideBar = function (v) {
    ls.setItem(openedSidebarKey, v)
    window.store.openedSideBar = v
  }
}
