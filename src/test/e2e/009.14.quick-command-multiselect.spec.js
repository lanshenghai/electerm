/**
 * multi selection (ctrl/shift click) and right-click batch delete for the
 * quick commands settings list
 */

const { _electron: electron } = require('@playwright/test')
const {
  test: it
} = require('@playwright/test')
const { describe } = it
const { expect } = require('./common/expect')
const log = require('./common/log')
const { isolatedAppOptions } = require('./common/isolated-app-options')

describe('quick command multi select', function () {
  it('ctrl and shift click build a selection and the context menu deletes it', async () => {
    const app = await electron.launch(isolatedAppOptions(it.info().outputPath('profile')))
    try {
      const page = await app.firstWindow()
      await page.waitForFunction(() => window.store?.configLoaded && window.store.currentTab, null, { timeout: 60000 })
      log('seed quick commands')
      await page.evaluate(() => {
        const { store } = window
        store.quickCommands.splice(0)
        store.setQuickCommandsInRightPanel(false)
        store.addItem({ id: 'qms-a', name: 'Multi alpha', command: 'echo a' }, 'quickCommands')
        store.addItem({ id: 'qms-b', name: 'Multi beta', command: 'echo b' }, 'quickCommands')
        store.addItem({ id: 'qms-c', name: 'Multi gamma', command: 'echo c' }, 'quickCommands')
        store.addItem({ id: 'qms-d', name: 'Multi delta', command: 'echo d' }, 'quickCommands')
      })
      log('open quick command setting')
      await page.evaluate(() => window.store.handleOpenQuickCommandsSetting())
      // the settings wrapper is a layout scaffold: both columns inside it
      // are absolutely positioned, so it never gets a box of its own and
      // reports hidden - assert the rows it contains instead
      const settings = page.locator('.setting-tabs-quick-commands')
      const row = id => settings.locator(`.item-list-unit[data-id="${id}"]`)
      await expect(row('qms-a')).toBeVisible()
      const multiRows = settings.locator('.item-list-unit.multi-selected')
      const menu = page.locator('.ant-dropdown')
      // ---- Phase 1: ctrl click toggles rows in and out of the selection
      log('ctrl click toggle')
      await row('qms-a').click({ modifiers: ['Control'] })
      await expect(multiRows).toHaveCount(1)
      await row('qms-b').click({ modifiers: ['Control'] })
      await expect(multiRows).toHaveCount(2)
      await row('qms-a').click({ modifiers: ['Control'] })
      await expect(multiRows).toHaveCount(1)
      await row('qms-a').click({ modifiers: ['Control'] })
      await expect(multiRows).toHaveCount(2)
      // ---- Phase 2: shift click selects the visible range from the anchor
      // (the last ctrl-clicked row, qms-a) through the clicked row and
      // replaces the previous selection; the anchor itself stays put
      log('shift click range')
      await row('qms-c').click({ modifiers: ['Shift'] })
      await expect(multiRows).toHaveCount(3)
      await row('qms-b').click({ modifiers: ['Shift'] })
      await expect(multiRows).toHaveCount(2)
      // ---- Phase 3: a plain click keeps its edit behavior and drops the
      // selection
      log('plain click clears')
      await row('qms-d').click()
      await expect(multiRows).toHaveCount(0)
      // ---- Phase 4: right click semantics and the context menu
      log('context menu')
      await row('qms-a').click({ modifiers: ['Control'] })
      await expect(multiRows).toHaveCount(1)
      // right clicking an unselected row narrows the selection to it
      await row('qms-c').click({ button: 'right' })
      await expect(multiRows).toHaveCount(1)
      await expect(menu).toBeVisible()
      await expect(menu.locator('.ant-dropdown-menu-item')).toHaveCount(1)
      // Escape closes the menu but keeps the selection
      await page.keyboard.press('Escape')
      await expect(menu).toBeHidden()
      await expect(multiRows).toHaveCount(1)
      // right clicking a selected row keeps the whole selection
      await row('qms-b').click({ modifiers: ['Control'] })
      await expect(multiRows).toHaveCount(2)
      await row('qms-c').click({ button: 'right' })
      await expect(multiRows).toHaveCount(2)
      await expect(menu).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(menu).toBeHidden()
      // ---- Phase 5: the checkbox manage mode is a separate selection:
      // entering it drops any modifier-click selection
      log('manage mode exclusivity')
      await page.locator('.qm-batch-btn').click()
      await expect(multiRows).toHaveCount(0)
      await page.locator('.qm-batch-cancel-btn').click()
      await expect(page.locator('.qm-batch-bar')).toHaveCount(0)
      // ---- Phase 6: the menu deletes the selection after confirmation
      log('context menu delete')
      await page.evaluate(() => {
        const { store } = window
        store.addQmLabels(['qms-a', 'qms-c'], ['hidden'])
        store.addQmLabels(['qms-b', 'qms-d'], ['visible'])
        store.setQmGroupByLabel(true)
        store.toggleQmLabelCollapsed('hidden')
      })
      await expect(row('qms-c')).toHaveCount(0)
      await row('qms-b').click({ modifiers: ['Control'] })
      await row('qms-d').click({ modifiers: ['Shift'] })
      await expect(multiRows).toHaveCount(2)
      await row('qms-b').click({ button: 'right' })
      await expect(menu).toBeVisible()
      await menu.locator('.ant-dropdown-menu-item').click()
      // the app's Modal.confirm is the custom component (common/modal),
      // not antd's: the wrapper is .custom-modal-wrap and the confirm
      // button is .custom-modal-ok-btn
      const confirm = page.locator('.custom-modal-wrap')
      await expect(confirm).toBeVisible()
      await confirm.locator('.custom-modal-ok-btn').click()
      await page.waitForFunction(() => {
        const ids = window.store.quickCommands.map(c => c.id)
        return !ids.includes('qms-b') && !ids.includes('qms-d')
      })
      expect(await page.evaluate(() => window.store.quickCommands.map(c => c.id).sort())).toEqual(['qms-a', 'qms-c'])
      await expect(multiRows).toHaveCount(0)
    } finally {
      await app.close()
    }
  })
})
