const { _electron: electron, test, expect } = require('@playwright/test')
const appOptions = require('./common/app-options')

test('right-clicking the bottom or right edge of the local pane opens the directory menu', async () => {
  const app = await electron.launch(appOptions)
  try {
    const page = await app.firstWindow()
    await page.locator('.session-current .term-sftp-tabs .type-tab').nth(1).click()
    const pane = page.locator('.session-current .sftp-local-section')
    await expect(pane.locator('.parent-file-item')).toBeVisible()

    const box = await pane.boundingBox()
    const footer = await page.locator('.main-footer:visible').boundingBox()
    const y = Math.min(box.y + box.height, footer.y) - 8
    const newFolder = page.getByRole('menuitem', { name: /New Folder/i })
    await page.mouse.click(box.x + box.width / 2, y, { button: 'right' })
    await expect(newFolder).toBeVisible()
    await page.mouse.click(box.x + box.width / 2, y)
    await expect(newFolder).toBeHidden()

    await page.mouse.click(box.x + box.width - 8, y, { button: 'right' })
    await newFolder.click()
    await expect(pane.locator('.sftp-item input')).toBeVisible()
  } finally {
    await app.close()
  }
})
