/**
 * multi selection (ctrl/shift click) and right-click batch delete for the
 * sidebar bookmark list
 */

const { _electron: electron } = require('@playwright/test')
const {
  test: it
} = require('@playwright/test')
const { describe } = it
it.setTimeout(100000)
const log = require('./common/log')
const { expect } = require('./common/expect')
const appOptions = require('./common/app-options')

describe('bookmark multi select', function () {
  it('ctrl and shift click build a selection and the context menu deletes it', async function () {
    const app = await electron.launch(appOptions)
    try {
      const page = await app.firstWindow()
      await page.waitForFunction(() => window.watchbookmarks && !window.store.initLoadingData)
      log('seed bookmarks')
      await page.evaluate(() => {
        const store = window.store
        store.setItems('bookmarks', [
          { id: 'bms-a', title: 'Multi alpha', type: 'local' },
          { id: 'bms-b', title: 'Multi beta', type: 'local' },
          { id: 'bms-c', title: 'Multi gamma', type: 'local' },
          { id: 'bms-d', title: 'Multi delta', type: 'local' }
        ])
        store.setItems('bookmarkGroups', [
          { id: 'default', title: 'Default', bookmarkIds: [] },
          { id: 'test-group', title: 'Test group', bookmarkIds: ['bms-a', 'bms-b', 'bms-c', 'bms-d'] }
        ])
        // bookmark rows render only under an expanded category
        store.expandBookmarks()
        store.pinned = true
        store.setOpenedSideBar('bookmarks')
      })
      const row = id => page.locator(`.sidebar-panel-bookmarks .tree-item[data-item-id="${id}"]`)
      await expect(row('bms-a')).toBeVisible()
      const multiRows = page.locator('.sidebar-panel-bookmarks .tree-item.multi-selected')
      const menu = page.locator('.ant-dropdown')
      // doubleClickToOpenBookmark is off by default, so a plain row click
      // opens a session; modifier clicks must not go through that path
      const tabsBefore = await page.evaluate(() => window.store.tabs.length)
      // ---- Phase 1: ctrl click toggles rows in and out of the selection
      // without opening any session
      log('ctrl click toggle')
      await row('bms-a').click({ modifiers: ['Control'] })
      await expect(multiRows).toHaveCount(1)
      await row('bms-b').click({ modifiers: ['Control'] })
      await expect(multiRows).toHaveCount(2)
      await row('bms-a').click({ modifiers: ['Control'] })
      await expect(multiRows).toHaveCount(1)
      await row('bms-a').click({ modifiers: ['Control'] })
      await expect(multiRows).toHaveCount(2)
      expect(await page.evaluate(() => window.store.tabs.length)).equal(tabsBefore)
      // group rows never join the selection: deleting a group would move its
      // children instead of dropping them, so clicking one - modifier or not -
      // only runs the group's own expand/toggle and leaves the selection alone
      await row('test-group').click({ modifiers: ['Control'] })
      // the ctrl click toggled the group closed: its rows unmount (two of
      // them were selected), so nothing is marked while they are gone
      await expect(row('bms-a')).toBeHidden()
      await row('test-group').click()
      await expect(row('bms-a')).toBeVisible()
      // the selection survived both group clicks: the re-expanded rows
      // come back still marked
      await expect(multiRows).toHaveCount(2)
      // ---- Phase 2: shift click selects the visible range from the anchor
      // (the last ctrl-clicked row, bms-a) through the clicked row and
      // replaces the previous selection; the anchor itself stays put
      log('shift click range')
      await row('bms-c').click({ modifiers: ['Shift'] })
      await expect(multiRows).toHaveCount(3)
      await row('bms-b').click({ modifiers: ['Shift'] })
      await expect(multiRows).toHaveCount(2)
      // ---- Phase 3: a plain click keeps its open behavior and drops the
      // selection
      log('plain click clears')
      await row('bms-d').click()
      await expect(multiRows).toHaveCount(0)
      // ---- Phase 4: right click semantics and the context menu
      log('context menu')
      await row('bms-a').click({ modifiers: ['Control'] })
      await expect(multiRows).toHaveCount(1)
      // right clicking an unselected row narrows the selection to it
      await row('bms-c').click({ button: 'right' })
      await expect(multiRows).toHaveCount(1)
      await expect(menu).toBeVisible()
      await expect(menu.locator('.ant-dropdown-menu-item')).toHaveCount(1)
      // Escape closes the menu but keeps the selection
      await page.keyboard.press('Escape')
      await expect(menu).toBeHidden()
      await expect(multiRows).toHaveCount(1)
      // right clicking a selected row keeps the whole selection
      await row('bms-b').click({ modifiers: ['Control'] })
      await expect(multiRows).toHaveCount(2)
      await row('bms-c').click({ button: 'right' })
      await expect(multiRows).toHaveCount(2)
      await expect(menu).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(menu).toBeHidden()
      // ---- Phase 5: the menu deletes the selection after confirmation
      log('context menu delete')
      // the selection entering here is [c, b] (phase 4 kept it); drop c so
      // the batch is exactly b + d
      await row('bms-c').click({ modifiers: ['Control'] })
      await expect(multiRows).toHaveCount(1)
      await row('bms-d').click({ modifiers: ['Control'] })
      await expect(multiRows).toHaveCount(2)
      await row('bms-b').click({ button: 'right' })
      await expect(menu).toBeVisible()
      await menu.locator('.ant-dropdown-menu-item').click()
      // the app's Modal.confirm is the custom component (common/modal),
      // not antd's: the wrapper is .custom-modal-wrap and the confirm
      // button is .custom-modal-ok-btn
      const confirm = page.locator('.custom-modal-wrap')
      await expect(confirm).toBeVisible()
      await confirm.locator('.custom-modal-ok-btn').click()
      await page.waitForFunction(() => {
        const ids = window.store.bookmarks.map(b => b.id)
        return !ids.includes('bms-b') && !ids.includes('bms-d')
      })
      expect(await page.evaluate(() => window.store.bookmarks.map(b => b.id).sort())).toEqual(['bms-a', 'bms-c'])
      await expect(multiRows).toHaveCount(0)
    } finally {
      await app.close()
    }
  })
})
