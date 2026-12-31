import { test, expect } from './fixture'

test('setup distinguishes browser loading from native registration and supports disconnect', async ({
  page,
  browserName,
}) => {
  await page.evaluate(() => {
    const w = window as any
    const old = w.__TAURI_INTERNALS__.invoke
    const installations = new Set()
    const folder = 'C:/Demo/GlossCase-X'
    w.__TAURI_INTERNALS__.invoke = async (cmd: string, args: any) => {
      if (cmd !== 'x_extension') return old(cmd, args)
      if (args.action === 'install') installations.add(args.browserName)
      if (args.action === 'remove') installations.delete(args.browserName)
      if (args.action === 'reveal') w.revealed = folder
      const prepared = installations.has(args.browserName)
      return { prepared, registered: prepared, browser: args.browserName, folder }
    }
  })
  const btn = (name: string) => page.getByRole('button', { name, exact: true })
  const modal = page.getByRole('dialog')
  await btn('本地资料库').click()
  await btn('X 浏览器扩展').click()
  await expect(btn('准备本机连接')).toBeEnabled()
  await expect(modal.getByText('本机连接已准备')).toHaveCount(0)
  await btn('准备本机连接').click()
  await expect(modal.getByText('本机连接已准备')).toBeVisible()
  await expect(modal.locator('code').first()).toHaveText('chrome://extensions')
  await expect(modal.locator('code').last()).toContainText('GlossCase-X')
  await page.mouse.move(20, 18)
  await page.waitForTimeout(320)
  await page.screenshot({ path: '.build/x-setup-' + browserName + '.png' })
  await btn('打开文件夹').click()
  await expect.poll(() => page.evaluate(() => (window as any).revealed)).toContain('GlossCase-X')
  await btn('Edge').click()
  await expect(btn('准备本机连接')).toBeEnabled()
  await btn('准备本机连接').click()
  await expect(modal.locator('code').first()).toHaveText('edge://extensions')
  await page.setViewportSize({ width: 820, height: 565 })
  await expect(btn('完成')).toBeInViewport()
  await expect(btn('打开文件夹')).toBeInViewport()
  expect(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  await btn('断开本机连接').click()
  await btn('取消').click()
  await expect(btn('断开本机连接')).toBeVisible()
  await btn('断开本机连接').click()
  await btn('确认断开').click()
  await expect(btn('准备本机连接')).toBeEnabled()
  await btn('Chrome').click()
  await expect(modal.locator('code').first()).toHaveText('chrome://extensions')
  await btn('完成').click()
  await expect(modal).not.toBeVisible()
  await expect(page.locator('h1')).toContainText('Symphony')
})

test('manual capture of direct X articles stays a single article, not a GitHub or X profile', async ({
  page,
}) => {
  const btn = (name: string) => page.getByRole('button', { name, exact: true })
  await btn('添加待读').click()
  await page
    .getByLabel('粘贴内容')
    .fill(
      '[一篇 X 长文](https://x.com/i/article/18100123400091990)\nhttps://x.com/i/articles/18100123400091990\nhttps://x.com/profile\nhttps://github.com/a/b',
    )
  await expect(page.locator('.capture-row')).toHaveCount(1)
  await page.locator('.checkbox input').uncheck()
  await btn('加入待读 1 条').click()
  await expect(page.locator('h1')).toHaveText('一篇 X 长文')
  await expect(page.locator('.meta')).toContainText('文章')
  await expect(btn('提取正文')).toHaveCount(0)
  await expect(btn('粘贴正文')).toBeVisible()
  await btn('文章').click()
  await expect(btn('一篇 X 长文')).toHaveCount(1)
})
