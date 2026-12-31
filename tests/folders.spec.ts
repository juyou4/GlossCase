import { test, expect } from './fixture'
import type { Locator, Page } from '@playwright/test'
import { DatabaseSync } from 'node:sqlite'

function controls(page: Page) {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const row = page.locator('.picked .row-button')
  const over = page.locator('.folder-over')
  const tile = (name: string) => page.locator('.folder-tile').filter({ has: button('打开文件夹 ' + name) })
  async function point(el: Locator, dx = 0.5, dy = 0.5, steps = 1) {
    const b = await el.boundingBox()
    if (!b) throw Error('Missing target ' + el.toString())
    await page.mouse.move(Math.floor(b.x + b.width * dx), Math.floor(b.y + b.height * dy), { steps })
  }
  async function lift() {
    await point(row, 0.35, 0.45)
    await page.mouse.down()
    await point(row, 0.16, 0.5, 3)
    await expect(page.locator('.drag-guide')).toBeVisible()
  }
  return { button, row, over, tile, point, lift }
}

test('pointer remains on the moving article on the same event, including the icon and both edges', async ({
  page,
  browserName,
}) => {
  const { button, over, row, lift, point } = controls(page)
  await page.goto('/?test-frame=windows')
  await expect(row).toContainText('Symphony')
  await page.evaluate(() => {
    ;(window as any).samples = []
    window.addEventListener('pointermove', (e) => {
      const ghost = document.querySelector('.drag-card:not(.releasing)')
      if (!ghost) return
      const b = ghost.getBoundingClientRect()
      ;(window as any).samples.push(Math.hypot(b.x + b.width / 2 - e.clientX, b.y + b.height / 2 - e.clientY))
    })
  })
  await lift()
  const home = button('智能体工程'),
    target = button('工程实践')
  await point(home, 0.47)
  await expect(page.locator('.folder-same')).toHaveAttribute('data-folder', '智能体工程')
  await expect(page.locator('.drag-guide')).toContainText('已在「智能体工程」')
  await page.mouse.up()
  await expect(button('撤销移动')).toHaveCount(0)
  await lift()
  for (const [x, y] of [
    [0.98, 0.55],
    [0.5, 0.52],
    [0.12, 0.22],
    [0.02, 0.73],
    [0.9, 0.88],
    [0.27, 0.49],
  ]) {
    await point(target, x, y, 5)
    await expect(over).toHaveAttribute('data-folder', '工程实践')
  }
  const delta: number[] = await page.evaluate(() => (window as any).samples)
  console.log(
    browserName +
      ' same-event drag samples ' +
      delta.length +
      ', max anchor error ' +
      Math.max(...delta) +
      'px',
  )
  expect(delta.length).toBeGreaterThanOrEqual(20)
  expect(Math.max(...delta)).toBeLessThan(0.6)
  await point(page.locator('.side .folder-row').first().locator('svg.folder-icon'))
  await expect(over).toHaveAttribute('data-folder', '工程实践')
  await expect(page.locator('.drag-guide')).toContainText('松开移入「工程实践」')
  await page.waitForTimeout(250)
  await page.screenshot({ path: '.build/drop-icon-' + browserName + '.png' })
  await page.mouse.up()
  await expect(row.locator('.row-topic')).toHaveText('工程实践')
  await button('撤销移动').click()
  await expect(row.locator('.row-topic')).toHaveText('智能体工程')
})

test('cancellation, missed targets and a click below threshold leave the database unchanged', async ({
  page,
}) => {
  const { button, point, lift, row } = controls(page)
  const second = page.locator('.row-button').nth(1)
  await point(second)
  await page.mouse.down()
  await page.mouse.move(
    ...(await second.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return [Math.floor(r.x + r.width / 2) + 1, Math.floor(r.y + r.height / 2) + 1] as const
    })),
  )
  await page.mouse.up()
  await expect(row).toContainText('长任务')
  await page.keyboard.press('ArrowUp')
  await expect(row).toContainText('Symphony')
  for (const mode of ['gap', 'interrupt', 'blur', 'escape']) {
    await lift()
    await point(button('工程实践'))
    if (mode === 'gap') await point(page.locator('.collection-title'))
    if (mode === 'interrupt')
      await page.evaluate(() => {
        const b = document.querySelector('.drag-source')!
        for (let id = 0; id < 20; id++)
          if (b.hasPointerCapture(id))
            b.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: id }))
      })
    if (mode === 'blur') await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    if (mode === 'escape') await page.keyboard.press('Escape')
    await page.mouse.up()
    await expect(page.locator('.drag-card,.drag-guide,.folder-over,.moving-file,.drag-source')).toHaveCount(0)
    await expect(button('撤销移动')).toHaveCount(0)
    await expect(row.locator('.row-topic')).toHaveText('智能体工程')
  }
  await page.reload()
  await expect(row.locator('.row-topic')).toHaveText('智能体工程')
})

test('real previews, three hinge poses, one-click entry and keyboard return to the same tile', async ({
  page,
  browserName,
}) => {
  const { button, tile, row } = controls(page)
  await page.goto('/?test-frame=windows')
  await expect(row).toContainText('Symphony')
  const scroll = await page.locator('.reader-scroll').evaluate((el) => {
    el.scrollTop = 142
    return el.scrollTop
  })
  await button('文件夹总览').click()
  await expect(page.locator('.case-sheet strong')).toHaveCount(3)
  await expect(page.getByRole('region', { name: '阅读区' })).toBeHidden()
  for (const pane of ['.reader', '.collection']) {
    const surface = page.locator(pane)
    await expect(surface).toHaveAttribute('inert', '')
    expect(
      await surface.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return [0.2, 0.5, 0.8].every(
          (y) => !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height * y)?.closest('.folder-shelf'),
        )
      }),
    ).toBeTruthy()
  }
  await expect(button('文件夹总览')).toHaveAttribute('aria-current', 'page')
  const item = tile('研究观察')
  await expect(item).toContainText('多智能体治理')
  await expect(item.locator('.case-caption')).toContainText('4 篇')
  await expect(item.locator('.case-pages>span')).toHaveCount(3)
  const angle = () =>
    item
      .locator('.folder-flap')
      .evaluate((el) =>
        Math.round((Math.acos(new DOMMatrixReadOnly(getComputedStyle(el).transform).m22) * 180) / Math.PI),
      )
  await page.mouse.move(552, 46)
  await expect.poll(angle).toBe(15)
  await page.waitForTimeout(460)
  await page.screenshot({ path: '.build/folders-' + browserName + '.png' })
  const choose = button('打开文件夹 研究观察')
  await choose.hover()
  await expect(item).toHaveAttribute('data-pose', 'peek')
  await expect.poll(angle).toBe(45)
  await page.waitForTimeout(390)
  await page.screenshot({ path: '.build/folder-peek-' + browserName + '.png' })
  await page.mouse.down()
  await expect(item).toHaveAttribute('data-pose', 'open')
  await expect.poll(angle).toBe(55)
  await page.mouse.move(552, 46)
  await page.mouse.up()
  await expect.poll(angle).toBe(15)
  await button('返回文库').click()
  await expect(page.locator('.reader-scroll')).toBeVisible()
  expect(await page.locator('.reader-scroll').evaluate((el) => el.scrollTop)).toBe(scroll)
  await button('文件夹总览').click()
  await choose.click()
  await expect(page.locator('.row-button')).toHaveCount(4)
  await expect(page.locator('.collection h2')).toHaveText('研究观察')
  await button('返回文件夹总览').click()
  await expect(choose).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(button('打开文件夹 智能体工程')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('.row-button')).toHaveCount(3)
  await expect(page.locator('h1')).toContainText('Symphony')
  await button('文件夹总览').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.folder-shelf')).toHaveCount(0)
  await expect(button('智能体工程')).toHaveAttribute('aria-current', 'page')
})

test('Space or dwell opens large drop targets and supports cancel, undo and collapsed rails', async ({
  page,
  browserName,
}) => {
  const { button, point, lift, tile, row, over } = controls(page)
  await button('文件夹').click()
  await lift()
  await page.keyboard.press('Space')
  await expect(page.locator('.folder-shelf.choosing')).toBeVisible()
  await point(tile('工程实践'))
  await expect(over).toHaveAttribute('data-folder', '工程实践')
  await page.keyboard.press('Space')
  await expect(page.locator('.folder-shelf')).toHaveCount(0)
  await point(button('文件夹总览'))
  await expect(page.locator('.folder-shelf.choosing')).toBeVisible()
  await point(tile('工程实践'))
  await expect(over).toHaveAttribute('data-folder', '工程实践')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.locator('.folder-shelf,.drag-guide,.drag-card')).toHaveCount(0)
  await expect(row.locator('.row-topic')).toHaveText('智能体工程')
  await button('文件夹').click()
  await lift()
  await page.keyboard.press('Space')
  await point(tile('研究观察'), 0.45, 0.37)
  await expect(tile('研究观察')).toHaveAttribute('data-pose', 'open')
  await expect(over).toHaveAttribute('data-folder', '研究观察')
  await page.waitForTimeout(880)
  await page.screenshot({ path: '.build/drop-big-' + browserName + '.png' })
  await page.mouse.up()
  await expect(page.locator('.folder-shelf')).toHaveCount(0)
  await expect(row.locator('.row-topic')).toHaveText('研究观察')
  await button('文件夹总览').click()
  await expect(tile('研究观察').locator('.case-sheet')).toContainText('Symphony')
  await button('撤销移动').click()
  await expect(tile('研究观察').locator('.case-sheet')).toContainText('多智能体治理')
  await button('返回文库').click()
  await button('收起侧栏').click()
  await expect(page.locator('.side')).toHaveCSS('width', '70px')
  await lift()
  await point(button('工程实践'))
  await expect(over).toHaveAttribute('data-folder', '工程实践')
  await page.mouse.up()
  await expect(row.locator('.row-topic')).toHaveText('工程实践')
  await page.reload()
  await expect(row.locator('.row-topic')).toHaveText('工程实践')
})

test('overview manages empty and renamed folders, and dropping a browser link asks before saving', async ({
  page,
  nativeLog,
}) => {
  const { button, tile } = controls(page)
  await button('文件夹总览').click()
  await button('在总览中新建文件夹').click()
  await page.getByLabel('文件夹名称', { exact: true }).fill('临时材料')
  await button('创建文件夹').click()
  await expect(tile('临时材料')).toContainText('空文件夹')
  await expect(tile('临时材料').locator('.case-sheet')).toHaveCount(0)
  await button('编辑文件夹 临时材料').click()
  await page.getByLabel('文件夹名称', { exact: true }).fill('论文阅读')
  await button('保存').click()
  await expect(tile('临时材料')).toHaveCount(0)
  const dest = tile('论文阅读')
  await expect(dest).toHaveCount(1)
  const send = async (type: string) =>
    dest.evaluate((el, type) => {
      const data = new DataTransfer()
      data.setData('text/uri-list', 'https://example.org/a-study')
      const ev = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data })
      el.querySelector('button')!.dispatchEvent(ev)
    }, type)
  await send('dragover')
  await expect(dest).toHaveClass(/folder-over/)
  await expect(page.locator('.drop')).toContainText('论文阅读')
  await send('drop')
  await expect(page.getByLabel('归入文件夹', { exact: true })).toHaveValue('论文阅读')
  const before = new DatabaseSync(nativeLog.database)
  expect(before.prepare('SELECT count(*) AS n FROM items').get()?.n).toBe(13)
  before.close()
  await page.getByLabel('收藏标题').fill('测试资料：一份论文')
  await page.locator('.checkbox input').uncheck()
  await button('加入待读 1 条').click()
  await expect(page.locator('h1')).toHaveText('测试资料：一份论文')
  await button('文件夹总览').click()
  await expect(dest.locator('.case-sheet')).toContainText('测试资料：一份论文')
  await expect(dest.locator('.case-leaf')).toHaveCount(0)
  await button('打开文件夹 论文阅读').click()
  await expect(page.locator('.row-button')).toHaveCount(1)
  await button('返回文件夹总览').click()
  await button('编辑文件夹 论文阅读').click()
  await button('移除文件夹').click()
  await button('确认移除').click()
  await expect(dest).toHaveCount(0)
  await button('返回文库').click()
  await expect(page.locator('.collection h2')).toHaveText('待读清单')
  await expect(page.locator('.row-button')).toHaveCount(14)
  await expect(page.locator('h1')).toContainText('测试资料')
})

test('folder search, sorting, long labels and edge scroll on a large library', async ({ page, nativeLog }) => {
  const { button, tile, point, lift, row } = controls(page)
  const db = new DatabaseSync(nativeLog.database)
  const insert = db.prepare('INSERT INTO folders(name) VALUES(?)')
  for (let i = 1; i <= 33; i++) insert.run('文章 ' + i)
  const longName = '开发中遇到的问题与解决记录'.repeat(4)
  insert.run(longName)
  db.close()
  await page.reload()
  await button('文件夹总览').click()
  await expect(page.locator('.folder-tile')).toHaveCount(37)
  await expect(page.getByLabel('查找文件夹')).toBeVisible()
  await button('文件夹排序').click()
  await button('最近收藏').click()
  await expect(page.locator('.folder-tile').first()).toHaveAttribute('data-folder', '智能体工程')
  await button('文件夹排序').click()
  await button('收藏数量').click()
  await expect(page.locator('.folder-tile').first()).toHaveAttribute('data-folder', '工程实践')
  await page.getByLabel('查找文件夹').fill('无匹配目标')
  await expect(page.getByText('没有匹配的文件夹')).toBeVisible()
  await button('显示全部').click()
  await page.getByLabel('查找文件夹').fill('问题')
  await expect(page.locator('.folder-tile')).toHaveCount(1)
  const name = tile(longName).locator('.case-caption strong')
  expect(
    await name.evaluate(
      (el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis',
    ),
  ).toBe(true)
  await button('清空文件夹搜索').click()
  const scroll = page.locator('.folder-scroll')
  await button('打开文件夹 文章 32').scrollIntoViewIfNeeded()
  const top = await scroll.evaluate((el) => el.scrollTop)
  expect(top).toBeGreaterThan(100)
  await button('打开文件夹 文章 32').click()
  await expect(page.locator('.collection h2')).toHaveText('文章 32')
  await button('返回文件夹总览').click()
  await expect(button('打开文件夹 文章 32')).toBeFocused()
  await expect(button('打开文件夹 文章 32')).toBeInViewport()
  expect(await scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(100)
  await button('待读清单').click()
  await expect(row).toContainText('Symphony')
  await lift()
  await page.keyboard.press('Space')
  await expect(scroll).toBeVisible()
  await point(scroll, 0.5, 0.982)
  await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(110)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.locator('.folder-shelf')).toHaveCount(0)
  await page.reload()
  await button('文件夹总览').click()
  await expect(page.locator('.shelf-order .trigger')).toContainText('收藏数量')
})

test('no clipped titles or controls at minimum size, dark mode, Windows and Mac frames', async ({
  page,
  browserName,
}) => {
  const { button } = controls(page)
  for (const mode of ['windows', 'mac']) {
    await page.goto('/?test-frame=' + mode)
    await button('文件夹总览').click()
    await expect(page.locator('.case-sheet strong')).toHaveCount(3)
    for (const [width, height] of [
      [820, 565],
      [1031, 618],
      [1120, 785],
      [1370, 872],
      [1710, 920],
    ]) {
      await page.setViewportSize({ width, height })
      await page.mouse.move(width * 0.45, 45)
      await page.waitForTimeout(410)
      const clipped = await page
        .locator(
          '.titlebar,.shelf-tools,.case-open,.folder-scroll,.case-byline,.case-sheet strong,.folder-grid,.shelf-order .trigger',
        )
        .evaluateAll((els) =>
          els
            .filter(
              (el) =>
                el.scrollWidth > el.clientWidth + 2 ||
                (el.matches('.case-sheet strong') &&
                  el.clientHeight < Number.parseFloat(getComputedStyle(el).lineHeight) * 1.9),
            )
            .map((el) => [el.className, el.clientWidth, el.scrollWidth, el.clientHeight]),
        )
      expect(clipped, mode + ' ' + width).toEqual([])
      const folders = await page
        .locator('.folder-tile')
        .evaluateAll((els) => els.map((el) => el.getBoundingClientRect()))
      expect(folders.every((r) => r.height >= 215 && r.right < width && r.bottom < height)).toBeTruthy()
      if (mode === 'mac' && width === 820)
        await page.screenshot({ path: '.build/folder-small-' + browserName + '.png' })
    }
  }
  await page.setViewportSize({ width: 1370, height: 872 })
  await button('切换到深色模式').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night')
  await page.mouse.move(621, 33)
  await page.waitForTimeout(750)
  await page.screenshot({ path: '.build/folder-night-' + browserName + '.png' })
  await button('返回文库').click()
  await button('阅读设置').click()
  await button('无封面').click()
  await page.keyboard.press('Escape')
  await button('文件夹总览').click()
  await expect(page.locator('.case-sheet strong')).toHaveCount(3)
  await expect(page.locator('.case-cover')).toHaveCount(0)
  await expect(page.locator('.case-excerpt')).toHaveCount(3)
})

test('reduced motion keeps folder drag, keyboard navigation and non-moving feedback', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload()
  const { button, tile, point, lift, row } = controls(page)
  await button('文件夹总览').click()
  const leaf = tile('工程实践').locator('.case-sheet')
  await expect(leaf.locator('strong')).toContainText('循环')
  const initial = await leaf.evaluate((el) => el.getBoundingClientRect().top)
  await button('打开文件夹 工程实践').hover()
  await page.waitForTimeout(160)
  expect(Math.abs(initial - (await leaf.evaluate((el) => el.getBoundingClientRect().top)))).toBeLessThan(0.5)
  await page.keyboard.press('Escape')
  await lift()
  await page.keyboard.press('Space')
  await point(tile('工程实践'), 0.82, 0.76)
  await expect(tile('工程实践')).toHaveClass(/folder-over/)
  await expect(page.locator('.drag-guide')).toContainText('松开移入')
  await page.mouse.up()
  await expect(row.locator('.row-topic')).toHaveText('工程实践')
  await expect(page.locator('.drag-card,.folder-shelf')).toHaveCount(0)
  await button('撤销移动').click()
  await expect(row.locator('.row-topic')).toHaveText('智能体工程')
})

test('folder colours survive rename, deletion and a restart in both views', async ({ page, browserName }) => {
  const { button, tile } = controls(page)
  await button('文件夹总览').click()
  const chip = () => page.getByRole('radio', { name: '松绿', exact: true })
  const fill = (title: string) =>
    page
      .locator('.folder-row')
      .filter({ has: button(title) })
      .locator('stop')
      .last()
      .getAttribute('stop-color')
  await button('编辑文件夹 研究观察').click()
  await expect(page.getByRole('radio')).toHaveCount(7)
  await expect(button('保存')).toBeDisabled()
  await page.locator('.folder-colour label').filter({ has: chip() }).click()
  await expect(chip()).toBeChecked()
  await expect(button('保存')).toBeEnabled()
  await page.waitForTimeout(380)
  await page.screenshot({ path: '.build/colours-' + browserName + '.png' })
  await button('保存').click()
  await expect.poll(() => fill('研究观察')).toBe('#53BFB3')
  await expect(tile('研究观察')).toHaveCSS('--folder-tone', '#53BFB3')
  await button('编辑文件夹 研究观察').click()
  await expect(chip()).toBeChecked()
  await page.getByLabel('文件夹名称', { exact: true }).fill('学术研究')
  await button('保存').click()
  await expect(tile('学术研究')).toHaveCSS('--folder-tone', '#53BFB3')
  await button('编辑文件夹 工程实践').click()
  await button('移除文件夹').click()
  await button('确认移除').click()
  await expect(tile('工程实践')).toHaveCount(0)
  await page.reload()
  await button('文件夹总览').click()
  await expect(tile('学术研究')).toHaveCSS('--folder-tone', '#53BFB3')
  await expect(tile('智能体工程')).toHaveCSS('--folder-tone', '#FFB756')
  await expect.poll(() => fill('学术研究')).toBe('#53BFB3')
  await expect(tile('学术研究').locator('.case-caption')).toHaveText(/4 篇/)
})
