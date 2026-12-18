const { _electron: electron } = require('@playwright/test')
const {
  test: it
} = require('@playwright/test')
const { describe } = it
it.setTimeout(100000)
const delay = require('./common/wait')
const log = require('./common/log')
const { expect } = require('./common/expect')
const appOptions = require('./common/app-options')
const e = require('./common/lang')
const extendClient = require('./common/client-extend')

describe('bookmark groups', function () {
  it('opens all bookmarks only after selecting the action from the group menu', async function () {
    const app = await electron.launch(appOptions)
    try {
      const page = await app.firstWindow()
      await page.waitForFunction(() => window.watchbookmarks && !window.store.initLoadingData)
      const openAllLabel = await page.evaluate(() => {
        const store = window.store
        store.setItems('bookmarks', [{ id: 'local-test', title: 'Local', type: 'local' }])
        store.setItems('bookmarkGroups', [
          { id: 'default', title: 'Default', bookmarkIds: [] },
          { id: 'test-group', title: 'Test group', bookmarkIds: ['local-test'] }
        ])
        window.openedGroups = []
        store.openAllBookmarkInCategory = group => window.openedGroups.push(group.id)
        store.pinned = true
        store.setOpenedSideBar('bookmarks')
        return window.translate('openAll')
      })

      const group = page.locator('.sidebar-panel-bookmarks .tree-list-row-group')
        .filter({ has: page.locator('[data-item-id="test-group"]') })
      const openAll = page.getByRole('menuitem', { name: openAllLabel })
      await group.hover()
      await expect(group.locator('.tree-item-op-wrap .anticon-folder-open')).toHaveCount(0)
      await expect(openAll).toBeHidden()
      await group.getByRole('button', { name: e('menu') }).click()
      await expect(openAll).toBeVisible()
      expect(await page.evaluate(() => window.openedGroups)).toEqual([])
      await openAll.click()
      await expect(openAll).toBeHidden()
      expect(await page.evaluate(() => window.openedGroups)).toEqual(['test-group'])
    } finally {
      await app.close()
    }
  })

  it('duplicates a bookmark from the sidebar row without opening it', async function () {
    const app = await electron.launch(appOptions)
    try {
      const page = await app.firstWindow()
      await page.waitForFunction(() => window.watchbookmarks && !window.store.initLoadingData)
      await page.evaluate(() => {
        const store = window.store
        store.setItems('bookmarks', [{ id: 'local-test', title: 'Local', type: 'local' }])
        store.setItems('bookmarkGroups', [
          { id: 'default', title: 'Default', bookmarkIds: [] },
          { id: 'test-group', title: 'Test group', bookmarkIds: ['local-test'] }
        ])
        // bookmark rows render only under an expanded category; only the
        // default group starts expanded
        store.expandBookmarks()
        store.pinned = true
        store.setOpenedSideBar('bookmarks')
      })

      const row = page.locator('.sidebar-panel-bookmarks .tree-list-row')
        .filter({ has: page.locator('[data-item-id="local-test"]') })
      await row.hover()
      // duplicate used to live on the settings tab only (the button was
      // gated off `staticList`); the sidebar row has to offer it too
      const duplicate = row.locator('.tree-item-op-wrap .anticon-copy')
      await expect(duplicate).toBeVisible()
      // The info-copy dropdown is titled plain "复制"/"copy" and zh titled the
      // duplicate button the same, so the duplicate was unfindable; its label
      // has to name what it duplicates
      const expectedTitle = await page.evaluate(() =>
        window.translate('duplicate') + ' ' + window.translate('bookmarks')
      )
      expect(await duplicate.getAttribute('title')).equal(expectedTitle)

      // doubleClickToOpenBookmark is off by default, so the sidebar's
      // onClickItem opens the session: duplicating must not go through it
      const tabsBefore = await page.evaluate(() => window.store.tabs.length)
      await duplicate.click()
      await delay(500)

      const after = await page.evaluate(() => {
        const store = window.store
        const bookmark = store.bookmarks.find(b => b.id !== 'local-test')
        const group = store.getBookmarkGroupsTotal().find(g => g.id === 'test-group')
        return {
          title: bookmark && bookmark.title,
          inSameGroup: Boolean(group && bookmark && group.bookmarkIds.includes(bookmark.id)),
          tabs: store.tabs.length
        }
      })
      expect(after.title).equal('Local(1)')
      expect(after.inSameGroup).equal(true)
      expect(after.tabs).equal(tabsBefore)
    } finally {
      await app.close()
    }
  })

  it('all buttons open proper bookmark tab', async function () {
    const electronApp = await electron.launch(appOptions)
    const client = await electronApp.firstWindow()
    extendClient(client, electronApp)
    await delay(3500)

    log('button:edit')
    await client.newConnection()
    await delay(2500)
    const sel = '.setting-wrap .ant-tabs-nav-list .ant-tabs-tab-active'
    await client.hasElem(sel)
    const text = await client.getText(sel)
    expect(text).equal(e('bookmarks'))

    log('click add category button')
    await client.click('.setting-wrap .anticon-folder.with-plus')

    const id = 'u567'
    await client.setValue('.setting-wrap .item-list-wrap input.ant-input', id)

    log('save it')
    const bookmarkGroupsCountPrev = await client.evaluate(() => {
      return window.store.bookmarkGroups.length
    })
    await delay(200)
    await client.click('.setting-wrap .ant-input-suffix .anticon-check')
    await delay(1200)
    const bookmarkGroupsCount = await client.evaluate(() => {
      return window.store.bookmarkGroups.length
    })
    expect(bookmarkGroupsCountPrev + 1).equal(bookmarkGroupsCount)
    await client.evaluate(() => {
      return window.store.setBookmarkGroups(
        window.store.bookmarkGroups.filter(d => d !== 'u567')
      )
    })
    await electronApp.close().catch(console.log)
  })
})
