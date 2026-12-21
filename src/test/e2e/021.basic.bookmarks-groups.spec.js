const { _electron: electron, expect: playwrightExpect } = require('@playwright/test')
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
  it('opens bookmarks and renames a category from the group menu', async function () {
    const app = await electron.launch(appOptions)
    try {
      const page = await app.firstWindow()
      await page.waitForFunction(() => window.watchbookmarks && !window.store.initLoadingData)
      const { openAllLabel, renameLabel, appearanceLabel } = await page.evaluate(() => {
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
        const t = window.translate
        return { openAllLabel: t('openAll'), renameLabel: t('rename'), appearanceLabel: `${t('edit')} ${t('icon')} / ${t('color')}` }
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

      await group.hover()
      await group.getByRole('button', { name: e('menu') }).click()
      await page.getByText(renameLabel, { exact: true }).click()
      const input = page.locator('.sidebar-panel-bookmarks .tree-list-editor-overlay input')
      await expect(input).toHaveValue('Test group')
      await input.fill('Renamed group')
      await input.press('Enter')
      await expect(group.getByText('Renamed group', { exact: true })).toBeVisible()
      expect(await page.evaluate(() => ({
        bookmarks: [...window.store.bookmarkGroups.find(group => group.id === 'test-group').bookmarkIds],
        opened: window.openedGroups
      }))).toEqual({ bookmarks: ['local-test'], opened: ['test-group'] })

      await group.hover()
      await group.getByRole('button', { name: e('menu') }).click()
      await page.getByText(appearanceLabel, { exact: true }).click()
      const picker = page.locator('.appearance-picker-panel:visible')
      await expect(picker).toBeVisible()
      const swatch = picker.locator('.color-picker-unit').first()
      const color = (await swatch.textContent()).match(/#[0-9a-f]{6}/i)[0]
      await swatch.click()
      await picker.getByRole('tab', { name: e('icon'), exact: true }).click()
      await picker.locator('.icon-picker-item').first().click()
      await input.click()
      await input.press('Enter')
      await expect(group.locator('img.item-icon')).toBeVisible()
      expect(await page.evaluate(() => {
        const { title, color, icon } = window.store.bookmarkGroups.find(item => item.id === 'test-group')
        return { title, color, icon }
      })).toEqual({ title: 'Renamed group', color, icon: playwrightExpect.any(String) })
    } finally {
      await app.close()
    }
  })

  it('can preserve or recursively delete the contents of a category', async function () {
    const app = await electron.launch(appOptions)
    try {
      const page = await app.firstWindow()
      await page.waitForFunction(() => window.watchbookmarks && !window.store.initLoadingData)
      await page.evaluate(() => {
        const store = window.store
        store.setConfig({ language: 'en_us' })
        store.setItems('bookmarks', ['kept', 'nested-kept', 'removed', 'nested-removed', 'shared'].map(
          id => ({ id, title: id, type: 'local' })
        ))
        store.setItems('bookmarkGroups', [
          { id: 'default', title: 'Default', bookmarkIds: ['shared'] },
          { id: 'keep-group', title: 'Keep group', bookmarkIds: ['kept'], bookmarkGroupIds: ['keep-child'] },
          { id: 'keep-child', title: 'Keep child', bookmarkIds: ['nested-kept'] },
          { id: 'delete-group', title: 'Delete group', bookmarkIds: ['removed', 'shared'], bookmarkGroupIds: ['delete-child'] },
          { id: 'delete-child', title: 'Delete child', bookmarkIds: [], bookmarkGroupIds: ['delete-grandchild'] },
          { id: 'delete-grandchild', title: 'Delete grandchild', bookmarkIds: ['nested-removed'] }
        ])
        store.pinned = true
        store.setOpenedSideBar('bookmarks')
      })

      const sidebar = page.locator('.sidebar-panel-bookmarks')
      const dialog = page.locator('.custom-modal-content').filter({ has: page.locator('.bookmark-group-delete-summary') })
      async function openDelete (id) {
        const row = sidebar.locator('.tree-list-row-group').filter({ has: page.locator(`[data-item-id="${id}"]`) })
        await row.hover()
        await row.getByRole('button', { name: e('menu') }).click()
        await page.getByText(e('del'), { exact: true }).click()
        await expect(dialog).toBeVisible()
      }

      await openDelete('keep-group')
      await dialog.getByRole('button', { name: e('cancel'), exact: true }).click()
      await expect(sidebar.locator('.tree-item[data-item-id="keep-group"]')).toBeVisible()
      await openDelete('keep-group')
      await dialog.getByRole('button', { name: 'Delete category only' }).click()
      await expect(sidebar.locator('.tree-item[data-item-id="keep-group"]')).toHaveCount(0)

      await openDelete('delete-group')
      await dialog.getByRole('button', { name: 'Delete category and contents' }).click()
      await expect(dialog).toHaveCount(0)
      expect(await page.evaluate(() => ({
        bookmarks: window.store.bookmarks.map(item => item.id).sort(),
        groups: window.store.bookmarkGroups.map(group => group.id).sort(),
        defaultBookmarks: [...window.store.bookmarkGroups.find(group => group.id === 'default').bookmarkIds].sort()
      }))).toEqual({
        bookmarks: ['kept', 'nested-kept', 'shared'],
        groups: ['default', 'keep-child'],
        defaultBookmarks: ['kept', 'shared']
      })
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
