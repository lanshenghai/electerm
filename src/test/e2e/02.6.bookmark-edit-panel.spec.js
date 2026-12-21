const { mkdir, readdir, readFile, writeFile } = require('node:fs/promises')
const { join } = require('node:path')
const { _electron: electron, test, expect: playwrightExpect } = require('@playwright/test')
const appOptions = require('./common/app-options')
const extendClient = require('./common/client-extend')
const e = require('./common/lang')
const { expect } = require('./common/expect')

// footerHeight from src/client/common/constants.js: the panel stops above it
const FOOTER_HEIGHT = 36

test('bookmark edit sub-window stays in the main area and follows its tab', async () => {
  const app = await electron.launch(appOptions)
  try {
    const page = await app.firstWindow()
    extendClient(page, app)
    await page.waitForFunction(() => window.store?.configLoaded)
    // pin the language so the test is hermetic on any machine locale
    await page.evaluate(() => window.store.setConfig({ language: 'en_us', onlyShowTitleInTab: false }))
    await page.waitForFunction(() => window.store.tabs.length && window.store.activeTabId)

    const otherTabId = await page.evaluate(() => window.store.activeTabId)

    // the bookmark and the session tab opened from it; port 1 refuses fast,
    // so the tab settles without ever reaching the network
    const tabId = await page.evaluate(() => {
      window.store.addItem({
        id: 'panel-bm-1',
        title: 'Panel bookmark',
        type: 'ssh',
        host: '127.0.0.1',
        port: 1,
        username: 'tester',
        password: 'test',
        enableSftp: false
      }, 'bookmarks')
      const group = window.store.bookmarkGroups.find(group => group.id === 'default')
      window.store.addItem({
        id: 'panel-bm-untitled',
        type: 'ssh',
        host: '192.0.2.42',
        port: 22,
        username: 'untitled'
      }, 'bookmarks')
      group.bookmarkIds.push('panel-bm-1', 'panel-bm-untitled')
      return window.store.onSelectBookmark('panel-bm-1')
    })
    expect(tabId).toBeTruthy()

    const editMenuItem = page.locator(
      `.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item:has(:text-is("${e('edit')} ${e('bookmarks')}"))`
    )

    // a status transition re-renders the tabs and can close the context
    // dropdown mid-interaction, so only right-click once every tab settled
    await page.waitForFunction(() => window.store.tabs.every(t => t.status && t.status !== 'processing'))
    await page.waitForTimeout(300)

    await page.evaluate(() => {
      const { store } = window
      store.pinned = true
      store.expandedKeys = ['default']
      store.setOpenedSideBar('bookmarks')
    })
    const sidebar = page.locator('.sidebar-panel-bookmarks')
    const bookmarkRow = sidebar.locator('.tree-list-row:has(.tree-item[data-item-id="panel-bm-1"])')
    await expect(bookmarkRow.locator('.tree-item-title .elli')).toHaveText('Panel bookmark')
    const untitledRow = sidebar.locator('.tree-item[data-item-id="panel-bm-untitled"]')
    await expect(untitledRow.locator('.tree-item-title .elli')).toHaveText('untitled@192.0.2.42:22')
    await bookmarkRow.hover()
    await bookmarkRow.locator('.edit-icon').click()
    await expect(sidebar).toBeVisible()

    const panel = page.locator('.bookmark-edit-panel')
    await expect(panel).toBeVisible({ timeout: 10000 })
    // the bookmark's form rendered inside, not an empty pane
    await expect(panel.locator('.bookmark-form-wrap')).toBeVisible()
    await expect(panel.locator('.bf-title')).toContainText(e('edit'))

    // state: bound to the session's tab, and the modal based flow untouched
    const state = await page.evaluate(() => ({
      itemId: window.store.bookmarkEditors[window.store.activeTabId]?.id,
      tabId: window.store.activeTabId,
      showModal: window.store.showModal
    }))
    expect(state.itemId).equal('panel-bm-1')
    expect(state.tabId).equal(tabId)
    expect(state.showModal).equal(0)

    // geometry: right of the sidebar, above the footer, never over the toolbar
    const geo = await page.evaluate(() => ({
      innerHeight: window.innerHeight,
      leftSideBarWidth: window.store.leftSideBarWidth
    }))
    expect(geo.leftSideBarWidth).toBeGreaterThan(0)
    const box = await panel.boundingBox()
    expect(box.width).toBeGreaterThan(0)
    const sidebarBox = await sidebar.boundingBox()
    expect(box.x).toBeGreaterThanOrEqual(sidebarBox.x + sidebarBox.width - 1)
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.y + box.height).toBeLessThanOrEqual(geo.innerHeight - FOOTER_HEIGHT + 1)
    // the left toolbar strip still hit-tests to itself, not the panel
    const coversToolbar = await page.evaluate(() => {
      const el = document.elementFromPoint(
        Math.floor(window.store.leftSideBarWidth / 2),
        Math.floor(window.innerHeight / 2)
      )
      return !!el?.closest('.bookmark-edit-panel')
    })
    expect(coversToolbar).equal(false)

    const sessionTab = page.locator(`.tabs .tab[data-id="${tabId}"]`)
    await expect(sessionTab.locator('.tab-title-text')).toHaveText('Panel bookmark')
    const otherTab = page.locator(`.tabs .tab[data-id="${otherTabId}"]`)
    const title = panel.locator('input[id$="_title"]')
    await expect(title).toHaveValue('Panel bookmark')
    await title.fill('Unsaved title')
    await otherTab.locator('.tab-title-text').click()
    await expect(panel).toBeHidden()
    await sessionTab.locator('.tab-title-text').click()
    await expect(panel).toBeVisible()
    await expect(title).toHaveValue('Unsaved title')

    // Split the sessions. The editor is clipped to the origin session and
    // its visibility still follows the focused tab across panes.
    await page.evaluate(({ tabId, otherTabId }) => {
      const { store } = window
      store.setLayout('c2', false)
      store.tabs.find(tab => tab.id === tabId).batch = 1
      store.clickTab(otherTabId, 0)
      store.clickTab(tabId, 1)
    }, { tabId, otherTabId })
    await expect(page.locator('.sessions-split')).toBeVisible()
    await sessionTab.locator('.tab-title-text').click()
    await expect(panel).toBeVisible()
    const otherSession = page.locator(`.session-wrap.session-${otherTabId}`)
    await expect(otherSession).toBeVisible()
    const splitBox = await panel.boundingBox()
    const otherPane = await otherSession.boundingBox()
    expect(splitBox.x).toBeGreaterThanOrEqual(otherPane.x + otherPane.width - 1)
    await otherTab.locator('.tab-title-text').click()
    await expect(panel).toBeHidden()
    await sessionTab.locator('.tab-title-text').click()
    await expect(title).toBeVisible()
    await expect(title).toHaveValue('Unsaved title')

    // the sub-window's own close affordance hides it
    await page.click('.bookmark-edit-panel .bf-close')
    await expect(panel).toHaveCount(0)
    expect(await page.evaluate(id => !!window.store.bookmarkEditors[id], tabId)).equal(false)

    // Reopening starts from the saved bookmark. The tab close button remains
    // available while editing and removes the editor with the session.
    await page.openContextMenu(`.tabs .tab[data-id="${tabId}"]`)
    await editMenuItem.click()
    await expect(panel).toBeVisible({ timeout: 10000 })
    await expect(title).toHaveValue('Panel bookmark')
    await title.fill('Updated bookmark')
    await panel.getByText(e('save'), { exact: true }).click()
    await page.waitForFunction(() => window.store.bookmarks.some(
      item => item.id === 'panel-bm-1' && item.title === 'Updated bookmark'
    ))
    await sessionTab.hover()
    await sessionTab.locator('.tab-close').click()
    await page.waitForFunction(id => !window.store.bookmarkEditors[id], tabId)
    await expect(panel).toHaveCount(0)

    // Editing a disconnected bookmark uses the active content pane and
    // leaves the set of open sessions alone.
    await otherTab.locator('.tab-title-text').click()
    const tabCount = await page.evaluate(() => window.store.tabs.length)
    await bookmarkRow.hover()
    await bookmarkRow.locator('.edit-icon').click()
    await expect(title).toHaveValue('Updated bookmark')
    expect(await page.evaluate(() => window.store.tabs.length)).equal(tabCount)
    expect(await page.evaluate(() => window.store.showModal)).equal(0)
    await panel.locator('.bf-close').click()

    // The empty workspace can also edit a bookmark without connecting.
    await page.evaluate(() => window.store.removeTabs(() => true))
    await page.waitForFunction(() => window.store.tabs.length === 0)
    await bookmarkRow.hover()
    await bookmarkRow.locator('.edit-icon').click()
    await expect(title).toHaveValue('Updated bookmark')
    await expect(sidebar).toBeVisible()
    const emptyEditorBox = await panel.boundingBox()
    expect(emptyEditorBox.x).toBeGreaterThanOrEqual(sidebarBox.x + sidebarBox.width - 1)
    expect(emptyEditorBox.y + emptyEditorBox.height).toBeLessThanOrEqual(geo.innerHeight - FOOTER_HEIGHT + 1)
    expect(await page.evaluate(() => window.store.tabs.length)).equal(0)
    expect(await page.evaluate(() => window.store.showModal)).equal(0)
    await panel.locator('.bf-close').click()
    await expect(panel).toHaveCount(0)
  } finally {
    await app.close()
  }
})

test('the sidebar bookmark toolbar manages bookmarks without opening settings', async () => {
  const app = await electron.launch(appOptions)
  try {
    const page = await app.firstWindow()
    await page.waitForFunction(() => window.store?.configLoaded && !window.store.initLoadingData)
    await page.evaluate(() => {
      const { store } = window
      store.setConfig({ language: 'en_us' })
      store.pinned = true
      store.setOpenedSideBar('bookmarks')
    })
    const sidebar = page.locator('.sidebar-panel-bookmarks')
    const toolbar = sidebar.locator('.bookmark-toolbar')
    const sidebarHeader = page.locator('.bookmarks-panel .sidebar-panel-heading')
    await expect(sidebarHeader.locator('.anticon-pushpin, .anticon-close')).toHaveCount(0)
    await expect(page.locator('.sidebar-panel-control')).toHaveCount(0)

    await toolbar.getByTitle(e('collapseAll')).click()
    expect(await page.evaluate(() => [...window.store.expandedKeys])).toEqual([])
    await toolbar.getByTitle(e('expandAll')).click()
    expect(await page.evaluate(() => window.store.expandedKeys.includes('default'))).toEqual(true)

    await toolbar.getByTitle(e('open') + ' ' + e('bookmarks')).click()
    const picker = page.locator('.custom-modal-content').filter({
      has: page.locator('.tree-select-wrapper')
    })
    await expect(picker).toBeVisible()
    await picker.getByText(e('cancel'), { exact: true }).click()
    await expect(picker).toHaveCount(0)

    await toolbar.getByTitle(`${e('new')} ${e('bookmarkCategory')}`).click()
    const groupName = sidebar.locator('.tree-list-editor-overlay input')
    await groupName.fill('Toolbar group')
    await groupName.press('Enter')
    await expect(sidebar.getByText('Toolbar group', { exact: true })).toBeVisible()

    await toolbar.getByTitle(`${e('new')} ${e('bookmarks')}`).click()
    const panel = page.locator('.bookmark-edit-panel')
    await expect(panel.locator('.bf-types')).toBeVisible()
    await panel.locator('input[id$="_title"]').fill('Toolbar bookmark')
    await panel.locator('input[id$="_host"]').fill('toolbar.example')
    await panel.getByText(e('save'), { exact: true }).click()
    await page.waitForFunction(() => window.store.bookmarks.some(item => item.title === 'Toolbar bookmark'))
    await expect(panel.locator('.bf-title')).toContainText(e('edit'))
    await panel.locator('.bf-close').click()

    await toolbar.getByTitle(e('edit'), { exact: true }).click()
    await expect(sidebar.locator('.tree-select-wrapper')).toBeVisible()
    await sidebar.getByText(e('cancel'), { exact: true }).click()

    const exportDir = test.info().outputPath('bookmark-export')
    await mkdir(exportDir, { recursive: true })
    await app.evaluate(({ ipcMain }, exportDir) => {
      ipcMain.removeHandler('show-open-dialog-sync')
      ipcMain.handle('show-open-dialog-sync', (_, options) => {
        if (options.properties.includes('openDirectory')) return [exportDir]
        return { fileContent: JSON.stringify([{ id: 'toolbar-import', host: 'imported.example' }]) }
      })
    }, exportDir)
    await toolbar.getByTitle(e('importFromFile')).click()
    await page.waitForFunction(() => window.store.bookmarks.some(item => item.id === 'toolbar-import'))

    await toolbar.getByTitle(e('export'), { exact: true }).click()
    await playwrightExpect.poll(async () => (await readdir(exportDir)).length).toBe(1)
    const [filename] = await readdir(exportDir)
    const exported = JSON.parse(await readFile(join(exportDir, filename), 'utf8'))
    expect(exported.bookmarks.some(item => item.id === 'toolbar-import')).toEqual(true)

    const shellPath = process.platform === 'win32' ? 'C:/Windows/System32/cmd.exe' : '/bin/sh'
    await app.evaluate(({ ipcMain }, { exportDir, shellPath }) => {
      ipcMain.removeHandler('show-open-dialog-sync')
      ipcMain.handle('show-open-dialog-sync', (_, options) => {
        if (options.properties.includes('openDirectory')) return [exportDir]
        return {
          fileContent: JSON.stringify([
            {
              'session.protocol': 'SSH',
              'session.target': 'tester@windterm.example',
              'session.port': 2222,
              'session.label': 'WindTerm SSH',
              'session.group': 'WindTerm>Lab',
              'session.autoLogin': 'original-only'
            },
            {
              'session.protocol': 'Telnet',
              'session.target': 'console.example',
              'session.label': 'WindTerm Telnet',
              'session.group': 'WindTerm>Lab'
            },
            {
              'session.protocol': 'Serial',
              'session.target': 'COM7',
              'session.label': 'WindTerm Serial',
              'serial.baudRate': 115200,
              'serial.parity': 'Even',
              'serial.flowControl': 'RTS/CTS'
            },
            {
              'session.protocol': 'Shell',
              'session.target': shellPath,
              'session.label': 'WindTerm Shell',
              'process.arguments': '--name "Shell profile"'
            }
          ])
        }
      })
    }, { exportDir, shellPath })
    const menu = toolbar.locator('.ant-dropdown-trigger')
    await menu.hover()
    await page.getByText(`${e('import')} WindTerm`, { exact: true }).click()
    await page.waitForFunction(() => window.store.bookmarks.some(item => item.host === 'windterm.example'))
    const importedGroup = await page.evaluate(() => window.store.bookmarkGroups.find(group => group.title === 'WindTerm'))
    expect(importedGroup.color).toBeFalsy()
    const importedGroupRow = sidebar.locator(`.tree-item[data-item-id="${importedGroup.id}"]`)
    await expect(importedGroupRow.locator('.category-color-tag')).toBeVisible()
    expect(await page.evaluate(() => {
      const { bookmarks, bookmarkGroups } = window.store
      const item = bookmarks.find(item => item.host === 'windterm.example')
      const group = bookmarkGroups.find(group => group.title === 'Lab')
      return {
        username: item.username,
        port: item.port,
        password: !!item.password,
        grouped: group?.bookmarkIds.includes(item.id)
      }
    })).toEqual({ username: 'tester', port: 2222, password: false, grouped: true })

    expect(await page.evaluate(() => {
      const item = window.store.bookmarks.find(item => item.host === 'console.example')
      return { type: item?.type, port: item?.port }
    })).toEqual({ type: 'telnet', port: 23 })

    const [serial, shell] = await page.evaluate(() => ['WindTerm Serial', 'WindTerm Shell'].map(
      title => window.store.bookmarks.find(item => item.title === title)
    ))
    expect(serial).toMatchObject({ type: 'serial', path: 'COM7', baudRate: 115200, parity: 'even', rtscts: true })
    expect(serial.color).toBeFalsy()
    const serialRow = sidebar.locator(`.tree-item[data-item-id="${serial.id}"]`)
    await expect(serialRow.locator('.tab-title-tag')).toBeVisible()
    const execField = process.platform === 'win32' ? 'execWindows' : process.platform === 'darwin' ? 'execMac' : 'execLinux'
    expect(shell).toMatchObject({ type: 'local', [execField]: shellPath, [execField + 'Args']: ['--name', 'Shell profile'] })

    const existingSessions = [
      {
        'session.protocol': 'SSH',
        'session.target': 'tester@windterm.example',
        'session.port': 2222,
        'session.label': 'WindTerm SSH',
        'session.group': 'WindTerm>Lab',
        'session.autoLogin': 'existing-setting'
      },
      {
        'session.protocol': 'Tcp',
        'session.target': 'raw.example',
        'session.label': 'WindTerm TCP',
        'session.port': 3333
      }
    ]
    const sourcePath = test.info().outputPath('user.sessions')
    await writeFile(sourcePath, JSON.stringify(existingSessions))
    await app.evaluate(({ ipcMain }, { exportDir, sourcePath }) => {
      ipcMain.removeHandler('show-open-dialog-sync')
      ipcMain.handle('show-open-dialog-sync', (_, options) => {
        return [options.properties.includes('openDirectory') ? exportDir : sourcePath]
      })
    }, { exportDir, sourcePath })

    const exportWindTerm = page.getByText(`${e('export')} WindTerm`, { exact: true })
    const windTermFiles = async () => (await readdir(exportDir)).filter(name => name.endsWith('.sessions'))
    async function previewMerge () {
      await sidebarHeader.hover()
      await expect(exportWindTerm).toBeHidden()
      await menu.hover()
      await exportWindTerm.click()
      await expect(page.locator('.windterm-merge-summary')).toBeVisible()
    }

    await previewMerge()
    const summary = page.locator('.windterm-merge-summary')
    const mergeDialog = page.locator('.custom-modal-content').filter({ has: summary })
    await expect(summary).toContainText('Existing WindTerm sessions kept: 2')
    await expect(summary).toContainText('Duplicate bookmarks skipped: 1')
    await expect(summary).toContainText('WindTerm Telnet')
    expect(await windTermFiles()).toEqual([])
    await mergeDialog.getByText(e('cancel'), { exact: true }).click()
    await expect(summary).toHaveCount(0)
    expect(await windTermFiles()).toEqual([])

    await previewMerge()
    await mergeDialog.getByText(e('save'), { exact: true }).click()
    await playwrightExpect.poll(async () => (await windTermFiles()).length).toBe(1)
    const [windTermFile] = await windTermFiles()
    const windTerm = JSON.parse(await readFile(join(exportDir, windTermFile), 'utf8'))
    expect(windTerm.slice(0, 2)).toEqual(existingSessions)
    expect(windTerm.filter(session => session['session.label'] === 'WindTerm SSH')).toHaveLength(1)
    expect(JSON.parse(await readFile(sourcePath, 'utf8'))).toEqual(existingSessions)
    expect(windTerm.find(session => session['session.label'] === 'WindTerm SSH')).toMatchObject({
      'session.target': 'tester@windterm.example',
      'session.group': 'WindTerm>Lab',
      'session.port': 2222
    })
    expect(windTerm.find(session => session['session.label'] === 'WindTerm Telnet')).toMatchObject({
      'session.protocol': 'Telnet',
      'session.target': 'console.example',
      'session.port': 23
    })
    expect(windTerm.find(session => session['session.label'] === 'WindTerm Serial')).toMatchObject({
      'session.protocol': 'Serial',
      'session.target': 'COM7',
      'serial.baudRate': 115200,
      'serial.flowControl': 'RTS/CTS'
    })
    expect(windTerm.find(session => session['session.label'] === 'WindTerm Shell')).toMatchObject({
      'session.protocol': 'Shell',
      'session.target': shellPath,
      'process.arguments': '--name "Shell profile"'
    })
    expect(JSON.stringify(windTerm)).not.toContain('original-only')

    await toolbar.getByTitle(e('loadSshConfigs')).click()
    await expect(page.locator('.ssh-config-list')).toBeVisible()
    expect(await page.evaluate(() => window.store.showModal)).equal(0)
  } finally {
    await app.close()
  }
})
