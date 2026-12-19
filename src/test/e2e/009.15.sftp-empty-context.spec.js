const { _electron, test, expect } = require('@playwright/test')
const appOptions = require('./common/app-options')
test('blank area opens local directory menu', async () => {
  const app = await _electron.launch(appOptions)
  try {
    const page = await app.firstWindow()
    page.on('pageerror', err => console.log(String(err)))
    await page.locator('.session-current .term-sftp-tabs .type-tab').nth(1).click()
    const pane = page.locator('.session-current .sftp-local-section')
    const list = pane.locator('.sftp-table-content')
    await expect(list.locator('.parent-file-item')).toBeVisible()
    console.log(await pane.evaluate(el => ['.sftp-table-content','.virtual-file-unit','.sftp-panel','.real-file-item',''].map(sel => {
      const node = sel ? el.querySelector(sel) : el
      return [sel,node?.getBoundingClientRect().toJSON()]
    })))
    const box = await list.boundingBox()
    for(const x of [box.width/2,box.width-4]) {
      const y = box.height-6
      console.log('target',await list.evaluate((el,[x,y]) => document.elementFromPoint(el.getBoundingClientRect().x+x,el.getBoundingClientRect().y+y)?.outerHTML.slice(0,300),[x,y]))
      await list.click({button:'right',position:{x,y}})
      await expect(page.getByRole('menuitem',{name:/New Folder/i})).toBeVisible()
      await list.click({position:{x,y}})
    }
  } finally {await app.close()}
})
