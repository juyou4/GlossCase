import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { test, expect } from './fixture'

const grip = (p: Page) => p.getByRole('separator', { name: '调整清单宽度' })
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const listWidth = (p: Page) =>
  p.locator('.collection').evaluate((el) => Math.round(el.getBoundingClientRect().width))
const preference = (p: Page) => p.evaluate(() => localStorage.getItem('gc-list-width'))

async function beginDrag(page: Page, dx: number) {
  const box = (await grip(page).boundingBox())!
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + 41, { steps: 6 })
}

test('standard list leads with titles and leaves useful reading space on the first screen', async ({
  page,
}) => {
  for (const [width, height] of [
    [820, 565],
    [1031, 565],
    [1370, 872],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(grip(page)).toBeVisible()
    const m = await page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect()
      const rows = box('.rows')
      const title = box('.picked strong'),
        meta = box('.picked .byline')
      const prose = box('.prose')
      return {
        visible: box('.reader-scroll').bottom - prose.top,
        measure: prose.width,
        toolsInset: Math.abs(box('.reader-tabs').left - prose.left),
        alignment: Math.abs(box('.collection-title').bottom - box('.reader-top').bottom),
        first: title.bottom <= meta.top,
        rows: [...document.querySelectorAll('.row-wrap')].filter(
          (e) => e.getBoundingClientRect().bottom <= rows.bottom + 0.5,
        ).length,
      }
    })
    expect(m.alignment).toBeLessThan(1)
    expect(m.visible, String(width)).toBeGreaterThan(height * 0.31)
    expect(m.measure).toBeLessThanOrEqual(721)
    expect(m.toolsInset).toBeLessThan(49)
    expect(m.first).toBe(true)
    expect(m.rows).toBeGreaterThanOrEqual(height === 565 ? 5 : 8)
  }
  await button(page, '紧凑列表').click()
  const dense = await page
    .locator('.picked .row-button')
    .evaluate(
      (el) =>
        el.querySelector('.brand')!.getBoundingClientRect().right <=
        el.querySelector('strong')!.getBoundingClientRect().left,
    )
  expect(dense).toBe(true)
})

test('drag resizes live and survives a restart, clamps temporarily, cancels and resets', async ({ page }) => {
  const start = await listWidth(page)
  const divider = grip(page)
  await expect(divider).toHaveAttribute('aria-controls', 'article-list')
  await beginDrag(page, 91)
  expect(await listWidth(page)).toBe(start + 91)
  expect(await preference(page)).toBeNull()
  await page.mouse.up()
  expect(await preference(page)).toBe(String(start + 91))
  await page.reload()
  await expect(divider).toHaveAttribute('aria-valuenow', String(start + 91))
  await page.setViewportSize({ width: 820, height: 565 })
  await expect(divider).toHaveAttribute('aria-valuemax', '293')
  await expect(divider).toHaveAttribute('aria-valuenow', '293')
  expect(
    await page.locator('.reader').evaluate((el) => Math.round(el.getBoundingClientRect().width)),
  ).toBeGreaterThanOrEqual(456)
  await page.setViewportSize({ width: 1370, height: 872 })
  await expect(divider).toHaveAttribute('aria-valuenow', String(start + 91))
  await page.evaluate(() => {
    document.addEventListener('dragstart', () => {
      document.body.dataset.nativeDrag = 'true'
    })
  })
  for (const abort of ['Escape', 'pointercancel', 'blur']) {
    await beginDrag(page, -85)
    expect(await listWidth(page)).toBe(start + 6)
    expect(await page.locator('body').getAttribute('data-native-drag')).toBeNull()
    if (abort === 'Escape') await page.keyboard.press('Escape')
    else if (abort === 'blur') await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    else await divider.dispatchEvent('pointercancel')
    await page.mouse.up()
    await expect(page.locator('.workspace')).not.toHaveClass(/resizing-list/)
    expect(await listWidth(page)).toBe(start + 91)
    expect(await preference(page)).toBe(String(start + 91))
  }
  await divider.dblclick()
  expect(await listWidth(page)).toBe(start)
  expect(await preference(page)).toBeNull()
  await expect(page.locator('h1')).toContainText('Symphony')
})

test('keyboard sizing, narrow headers, single empty state and focus mode retain the same article', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('gc-list-width', 'invalid'))
  await page.goto('/?test-frame=mac')
  const divider = grip(page)
  await expect(divider).toBeVisible()
  const auto = await listWidth(page)
  await divider.press('ArrowRight')
  expect(await listWidth(page)).toBe(auto + 16)
  await divider.press('Shift+ArrowLeft')
  expect(await listWidth(page)).toBe(auto + 12)
  await divider.press('End')
  await expect(divider).toHaveAttribute('aria-valuenow', '520')
  await divider.press('Home')
  await expect(divider).toHaveAttribute('aria-valuenow', '252')
  await page.setViewportSize({ width: 820, height: 565 })
  await button(page, '专注阅读').click()
  await expect(divider).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(divider).toBeVisible()
  const paper = button(page, '论文')
  const original = (await paper.boundingBox())!
  await paper.click()
  await expect(page.locator('.empty')).toHaveCount(1)
  await expect(page.locator('.empty')).toBeInViewport()
  await expect(divider).toBeHidden()
  const empty = (await paper.boundingBox())!
  expect(Math.abs(original.x - empty.x)).toBeLessThan(1)
  expect(Math.abs(original.y - empty.y)).toBeLessThan(1)
  const status = (await page.locator('.empty').boundingBox())!
  expect(Math.abs(status.x + status.width / 2 - (62 + 820 - 9) / 2)).toBeLessThan(3)
  await button(page, '清除筛选').click()
  await expect(page.locator('h1')).toContainText('Symphony')
  expect(await listWidth(page)).toBe(252)
  await divider.press('Enter')
  expect(await preference(page)).toBeNull()
  expect(await listWidth(page)).toBe(264)
})

test('the same paragraph stays at the top when the reader reflows', async ({ page }) => {
  await page.setViewportSize({ width: 1270, height: 772 })
  await button(page, '更多操作').click()
  await page.locator('.menuitem').filter({ hasText: '粘贴正文' }).click()
  const body = Array.from(
    { length: 93 },
    (_, i) =>
      '第' +
      (i + 1) +
      '段。' +
      '长任务需要明确的完成标准、对照组和独立复验。与 AI 讨论时，保留原文证据有助于追踪决策和结论。'.repeat(
        2 + (i % 3),
      ),
  ).join('\n\n')
  await page.getByLabel('正文', { exact: true }).fill(body)
  await button(page, '保存').click()
  const scroll = page.locator('.reader-scroll')
  await expect(scroll.locator('article p')).toHaveCount(93)
  const div = grip(page)
  await div.press('Home')
  await expect(div).toHaveAttribute('aria-valuenow', '252')
  const firstVisible = () =>
    scroll.evaluate((el) => {
      const top = el.getBoundingClientRect().top
      return [...el.querySelectorAll('article p')].findIndex((p) => p.getBoundingClientRect().bottom > top)
    })
  await scroll.evaluate((el) => {
    el.scrollTop = (el.scrollHeight - el.clientHeight) * 0.65
  })
  const first = await firstVisible()
  expect(first).toBeGreaterThan(48)
  const before = await scroll.evaluate((el) => el.scrollHeight)
  await beginDrag(page, 310)
  await page.mouse.up()
  await expect(div).toHaveAttribute('aria-valuenow', '520')
  expect(await scroll.evaluate((el) => el.scrollHeight)).toBeGreaterThan(before * 1.15)
  await expect.poll(firstVisible).toBe(first)
  await div.dblclick()
  await expect.poll(firstVisible).toBe(first)
  await button(page, '专注阅读').click()
  await expect(div).toBeHidden()
  await expect.poll(firstVisible).toBe(first)
  await page.keyboard.press('Escape')
  await expect(div).toBeVisible()
  await page.setViewportSize({ width: 820, height: 565 })
  await expect.poll(firstVisible).toBe(first)
})

test('short windows keep grouped note actions, tall edits, long capture rows and version accessible', async ({
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 565 })
  const btn = (n: string) => button(page, n)
  await btn('笔记').click()
  const back = btn('回到阅读'),
    create = btn('新建笔记')
  await expect(back).toBeInViewport()
  await expect(create).toBeInViewport()
  const a = (await back.boundingBox())!,
    b = (await create.boundingBox())!
  expect(Math.abs(a.y - b.y)).toBeLessThan(1)
  expect(a.height).toBe(b.height)
  await create.click()
  await expect(page.getByLabel('我的笔记')).toBeFocused()
  const modal = page.getByRole('dialog')
  await modal.evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((animation) => animation.finished))
  })
  const footer = modal.locator('.footer')
  const edit = page.getByLabel('我的笔记')
  await edit.fill('离线笔记与原文的交叉验证。')
  await page.getByLabel('AI 讨论').fill('关于引用和复现的讨论。'.repeat(40))
  await modal.locator('textarea').evaluateAll((els) => {
    for (const el of els) el.style.height = '260px'
  })
  expect(await modal.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(100)
  for (const end of [false, true]) {
    await modal.evaluate((el, end) => {
      el.scrollTop = end ? el.scrollHeight : 0
    }, end)
    const bounds = (await modal.boundingBox())!
    const head = (await modal.locator('.modal-head').boundingBox())!
    const tail = (await footer.boundingBox())!
    expect(head.y).toBeGreaterThanOrEqual(bounds.y)
    expect(tail.y + tail.height).toBeLessThanOrEqual(bounds.y + bounds.height + 1)
  }
  await btn('保存笔记').click()
  await expect(modal).toBeHidden()
  await expect(page.locator('.note-card')).toHaveCount(1)
  await btn('添加待读').click()
  const sample = Array.from(
    { length: 10 },
    (_, i) =>
      '[Review ' + i + ' ' + 'example'.repeat(35) + '](https://example.org/' + i + '/' + 'a'.repeat(180) + ')',
  ).join('\n')
  await page.getByLabel('粘贴内容').fill(sample)
  await expect(page.locator('.capture-row')).toHaveCount(10)
  await expect(btn('加入待读 10 条')).toBeInViewport()
  const overflow = await modal
    .locator('.previewlist,.capture-row,.modal-head,.footer,.folder-picker')
    .evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className))
  expect(overflow).toEqual([])
  await page.getByLabel('粘贴内容').fill('')
  await btn('取消').click()
  await page.locator('.local').click()
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
  await expect(page.locator('.about')).toContainText('GlossCase · ' + version)
})
