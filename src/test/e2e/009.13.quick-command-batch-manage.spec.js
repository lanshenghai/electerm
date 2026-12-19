/**
 * batch management and label group maintenance for the quick commands settings list
 */

const { _electron: electron } = require('@playwright/test')
const {
  test: it
} = require('@playwright/test')
const { describe } = it
const { expect } = require('./common/expect')
const log = require('./common/log')
const { isolatedAppOptions } = require('./common/isolated-app-options')

describe('quick command batch manage', function () {
  it('batch selects, labels, deletes, and the label manager renames and deletes labels', async () => {
    const app = await electron.launch(isolatedAppOptions(it.info().outputPath('profile')))
    try {
      const page = await app.firstWindow()
      await page.waitForFunction(() => window.store?.configLoaded && window.store.currentTab, null, { timeout: 60000 })
      log('seed quick commands')
      await page.evaluate(() => {
        const { store } = window
        store.quickCommands.splice(0)
        store.setQuickCommandsInRightPanel(false)
        store.addItem({ id: 'qcb-a', name: 'Batch alpha', command: 'echo a', labels: ['srv'] }, 'quickCommands')
        store.addItem({ id: 'qcb-b', name: 'Batch beta', command: 'echo b', labels: ['srv'] }, 'quickCommands')
        store.addItem({ id: 'qcb-c', name: 'Batch gamma', command: 'echo c', labels: ['net'] }, 'quickCommands')
        store.addItem({ id: 'qcb-d', name: 'Batch delta', command: 'echo d' }, 'quickCommands')
      })
      log('open quick command setting')
      await page.evaluate(() => window.store.handleOpenQuickCommandsSetting())
      // the settings wrapper is a layout scaffold: both columns inside it
      // are absolutely positioned, so it never gets a box of its own and
      // reports hidden - assert the toolbar it contains instead
      const settings = page.locator('.setting-tabs-quick-commands')
      await expect(settings.locator('.qm-group-btn')).toBeVisible()
      const readLabels = () => page.evaluate(() => window.store.quickCommands.map(c => c.labels || null))
      // ---- Phase A: grouping + batch ----
      log('group by label')
      await page.locator('.qm-group-btn').click()
      const groups = settings.locator('.qm-label-group-list')
      await expect(groups).toHaveCount(3)
      const srvGroup = groups.filter({
        has: page.locator('.qm-label-name', { hasText: /^srv$/ })
      })
      await expect(srvGroup).toHaveCount(1)
      log('batch mode')
      await page.locator('.qm-batch-btn').click()
      await expect(page.locator('.qm-batch-bar')).toBeVisible()
      await expect(settings.locator('.qm-item-check')).toHaveCount(4)
      await expect(page.locator('.qm-batch-add-btn')).toBeDisabled()
      await expect(page.locator('.qm-batch-remove-btn')).toBeDisabled()
      await expect(page.locator('.qm-batch-del-btn')).toBeDisabled()
      const srvHeadCheck = srvGroup.locator('.qm-label-group-check').getByRole('checkbox')
      await srvHeadCheck.click()
      await expect(page.locator('.qm-batch-count')).toHaveText(/^2 /)
      const barCheck = page.locator('.qm-batch-bar').getByRole('checkbox')
      await expect(barCheck).toHaveJSProperty('indeterminate', true)
      await expect(srvHeadCheck).toBeChecked()
      await settings.locator('.item-list-unit[data-id="qcb-c"] .list-item-title').click()
      await expect(page.locator('.qm-batch-count')).toHaveText(/^3 /)
      await expect(barCheck).toHaveJSProperty('indeterminate', true)
      // antd 6 dropped .ant-select-selector: click the root .ant-select to
      // open it, then the delegated focus lands on input.ant-select-input
      await page.locator('.qm-batch-label-select').click()
      await page.keyboard.type('ops')
      await page.keyboard.press('Enter')
      await page.keyboard.press('Escape')
      await expect(page.locator('.qm-batch-label-select .ant-select-selection-item-content')).toHaveText('ops')
      await expect(page.locator('.qm-batch-add-btn')).toBeEnabled()
      await page.locator('.qm-batch-add-btn').click()
      expect(await readLabels()).toEqual([['srv', 'ops'], ['srv', 'ops'], ['net', 'ops'], null])
      await expect(groups).toHaveCount(4)
      await page.locator('.qm-batch-remove-btn').click()
      expect(await readLabels()).toEqual([['srv'], ['srv'], ['net'], null])
      await expect(groups).toHaveCount(3)
      log('exit manage mode')
      await page.locator('.qm-batch-cancel-btn').click()
      await expect(page.locator('.qm-batch-bar')).toHaveCount(0)
      await expect(page.locator('.qm-group-btn')).toBeVisible()
      // ---- Phase B: label manager ----
      log('label manager')
      await page.locator('.qm-label-manage-btn').click()
      const manager = page.locator('.qm-label-manager-modal')
      await expect(manager).toBeVisible()
      const managerRows = manager.locator('.qm-label-manager-row')
      await expect(managerRows).toHaveCount(2)
      const srvRow = managerRows.filter({
        has: page.locator('.qm-label-manager-name', { hasText: /^srv$/ })
      })
      await expect(srvRow.locator('.qm-label-manager-count')).toHaveText('2')
      await page.evaluate(() => window.store.setQmFilterLabel('srv'))
      await srvRow.locator('.anticon-edit').click()
      const renameInput = manager.locator('.qm-label-manager-input')
      await expect(renameInput).toHaveValue('srv')
      await renameInput.fill('server')
      await renameInput.press('Enter')
      await expect(renameInput).toHaveCount(0)
      await expect(manager.locator('.qm-label-manager-name', { hasText: /^server$/ })).toBeVisible()
      // rename walks every item, so the unlabelled one normalises to []
      expect(await readLabels()).toEqual([['server'], ['server'], ['net'], []])
      await expect(settings.locator('.qm-label-group-list .qm-label-name', { hasText: /^server$/ })).toHaveCount(1)
      expect(await page.evaluate(() => window.store.qmFilterLabel)).toBe('server')
      await page.evaluate(() => window.store.setQmFilterLabel('net'))
      const netRow = managerRows.filter({
        has: page.locator('.qm-label-manager-name', { hasText: /^net$/ })
      })
      await netRow.locator('.anticon-delete').click()
      await page.locator('.ant-popconfirm .ant-btn-primary:visible').click()
      await expect(managerRows).toHaveCount(1)
      expect(await page.evaluate(() => window.store.qmFilterLabel)).toBe('')
      expect(await readLabels()).toEqual([['server'], ['server'], [], []])
      await manager.locator('.ant-modal-close').click()
      await expect(manager).toBeHidden()
      // ---- Phase C: batch delete ----
      log('batch delete')
      await page.locator('.qm-batch-btn').click()
      await expect(page.locator('.qm-batch-bar')).toBeVisible()
      await expect(settings.locator('.qm-item-check')).toHaveCount(4)
      await barCheck.click()
      await expect(page.locator('.qm-batch-count')).toHaveText(/^4 /)
      await expect(barCheck).toBeChecked()
      await expect(barCheck).toHaveJSProperty('indeterminate', false)
      await page.locator('.qm-batch-del-btn').click()
      await page.locator('.ant-popconfirm .ant-btn-primary:visible').click()
      await page.waitForFunction(() => window.store.quickCommands.length === 0)
      await expect(page.locator('.qm-batch-bar')).toHaveCount(0)
      await expect(page.locator('.qm-group-btn')).toBeVisible()
      await expect(settings.locator('.qm-item-check')).toHaveCount(0)
      await expect(settings.locator('.qm-label-group-list')).toHaveCount(0)
    } finally {
      await app.close()
    }
  })
})
