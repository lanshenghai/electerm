const { _electron: electron } = require('@playwright/test')
const { test: it, expect } = require('@playwright/test')
const { describe } = it
const delay = require('./common/wait')
const { nanoid } = require('nanoid')
const appOptions = require('./common/app-options')
const extendClient = require('./common/client-extend')

describe('Local bookmark', function () {
  it('should create a local bookmark and verify history', async function () {
    const electronApp = await electron.launch(appOptions)
    const client = await electronApp.firstWindow()
    extendClient(client, electronApp)

    await delay(3500)

    // Get initial history count
    const initialHistoryCount = await client.evaluate(() => {
      return window.store.history.length
    })

    // Open bookmark form
    await client.newConnection()
    await delay(500)

    // Select local bookmark type
    await client.click('.setting-wrap .ant-radio-button-wrapper', 3)
    await delay(500)

    // Generate a unique title for the bookmark
    const bookmarkTitle = `Local-${nanoid()}`
    const type = 'local'

    // Fill in bookmark details
    await client.setValue('.setting-wrap input[id="local-form_title"]', bookmarkTitle)
    await client.click('#local-form_runScripts_0_script')
    await client.setValue('#local-form_runScripts_0_script_editor', 'ls')
    await client.click('#local-form_title')

    // Save and connect
    await client.click('.setting-wrap .ant-btn-primary:visible')
    await delay(2000)

    // Verify that the history has been updated
    const historyItem = await client.evaluate(() => {
      const history = window.store.history
      return history[0]
    })

    expect(historyItem.tab.title).toEqual(bookmarkTitle)
    expect(historyItem.tab.type).toEqual(type)

    // Verify history count has increased
    const newHistoryCount = await client.evaluate(() => {
      return window.store.history.length
    })
    expect(newHistoryCount).toEqual(initialHistoryCount + 1)

    const sidebar = client.locator('.sidebar-list')
    const bookmarksButton = client.locator('.bookmark-sidebar-toggle')
    const historyButton = client.locator('.history-sidebar-toggle')
    const history = sidebar.locator('.sidebar-panel-history')

    await bookmarksButton.click()
    await expect(sidebar.locator('.sidebar-panel-bookmarks')).toBeVisible()
    await expect(history).toHaveCount(0)
    await historyButton.click()
    await expect(bookmarksButton).toHaveAttribute('aria-expanded', 'false')
    await expect(historyButton).toHaveAttribute('aria-expanded', 'true')
    await expect(sidebar.locator('.sidebar-panel-bookmarks')).toHaveCount(0)

    const historyRow = history.locator('.item-list-unit').filter({ hasText: bookmarkTitle })
    await expect(historyRow).toBeVisible()
    const sort = history.getByRole('switch')
    const sorting = await sort.getAttribute('aria-checked')
    await sort.click()
    await expect(sort).toHaveAttribute('aria-checked', sorting === 'true' ? 'false' : 'true')

    const tabCount = await client.evaluate(() => window.store.tabs.length)
    await historyRow.click()
    await client.waitForFunction(count => window.store.tabs.length === count + 1, tabCount)

    await historyButton.click()
    await expect(historyButton).toHaveAttribute('aria-expanded', 'false')
    await expect(history).toHaveCount(0)

    await electronApp.close().catch(console.log)
  })
})
