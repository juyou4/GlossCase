import { test, expect } from './fixture'
import type { Page } from '@playwright/test'
import { DatabaseSync } from 'node:sqlite'

const palettes = [
  ['graphite', '素墨'],
  ['paper', '暖纸'],
  ['mist', '雾蓝'],
  ['sage', '松青'],
  ['apricot', '陶茶'],
  ['rose', '烟玫'],
] as const

function ui(page: Page) {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const palette = (name: string) => page.getByRole('radio', { name, exact: true })
  const picker = button('主题配色')
  const root = page.locator('html')
  const panel = page.getByRole('region', { name: '主题配色' })
  const focus = async (name: string) => {
    await expect(palette(name)).toBeChecked()
    await expect(palette(name)).toBeFocused()
  }
  return { button, palette, picker, root, panel, focus }
}

test('new mark, folding rail, folder grid and page and pencil icons are live SVGs', async ({
  page,
  browserName,
}) => {
  const { button } = ui(page)
  await page.goto('/?test-frame=windows')
  const mark = page.locator('.wordmark img')
  await expect(mark).toHaveAttribute('src', /mark\.png$/)
  expect(
    await mark.evaluate(async (el) => {
      const img = el as HTMLImageElement
      await img.decode()
      return img.naturalWidth
    }),
  ).toBe(128)
  expect(await page.locator('link[rel=icon]').evaluate((el) => (el as HTMLLinkElement).href)).toBe(
    await mark.evaluate((el) => (el as HTMLImageElement).currentSrc),
  )
  const toggle = page.locator('.rail-toggle')
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(toggle).toHaveAttribute('aria-controls', 'library-sidebar')
  for (const [label, kind] of [
    ['收起侧栏', 'sidebar'],
    ['文件夹总览', 'folders'],
    ['阅读', 'read'],
    ['笔记', 'notes'],
    ['主题配色', 'palette'],
  ]) {
    const owner = button(label)
    const icon = owner.locator('.motion-icon .ti-' + kind)
    await expect(icon).toHaveCount(1)
    await expect(icon).toHaveAttribute('aria-hidden', 'true')
    const b = await icon.boundingBox()
    expect(b!.width).toBeGreaterThanOrEqual(20)
    expect(b!.width).toBe(b!.height)
    await owner.hover()
    await expect
      .poll(() =>
        icon.evaluate((el) => el.getAnimations({ subtree: true }).some((a) => a.playState === 'running')),
      )
      .toBeTruthy()
    if (label === '收起侧栏') {
      await expect(page.locator('.floating-help')).toHaveText('收起侧栏')
    }
  }
  await page.mouse.move(485, 35)
  await expect
    .poll(() =>
      page
        .locator('.reader-tabs,.shelf-link,.theme-tools,.rail-toggle')
        .evaluateAll((els) =>
          els.some((e) => e.getAnimations({ subtree: true }).some((a) => a.playState === 'running')),
        ),
    )
    .toBeFalsy()
  await expect(button('文件夹总览').locator('.gc-tile')).toHaveCount(4)
  const direction = () =>
    toggle.locator('.gc-direction').evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m11)
  await expect.poll(direction).toBe(-1)
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect.poll(direction).toBe(1)
  await page.mouse.move(485, 35)
  await page.waitForTimeout(520)
  await toggle.click()
  await button('笔记').click()
  await expect(button('笔记')).toHaveAttribute('aria-pressed', 'true')
  await expect(button('回到阅读').locator('.ti-read')).toBeVisible()
  await page.mouse.move(481, 34)
  await page.waitForTimeout(510)
  await page.screenshot({ path: '.build/notes-tab-' + browserName + '.png' })
  await button('阅读').click()
  await expect(page.locator('.article-tools .ti-read')).toHaveCount(2)
  await expect(page.locator('.take-note .ti-notes')).toHaveCount(1)
  const ids = await page.locator('svg [id]').evaluateAll((els) => els.map((e) => e.id))
  expect(new Set(ids).size).toEqual(ids.length)
})

test('palette keyboard navigation, return focus, day/night persistence and pre-0.4 preferences', async ({
  page,
}) => {
  const { root, button, picker, palette, panel, focus } = ui(page)
  const article = await page.locator('h1').innerText()
  await page.evaluate(() => {
    localStorage.setItem('gc-theme', 'night')
    localStorage.setItem('gc-artwork', 'lake')
    localStorage.setItem('gc-palette', 'retired-value')
  })
  await page.reload()
  await expect(root).toHaveAttribute('data-palette', 'graphite')
  await expect(root).toHaveAttribute('data-theme', 'night')
  await expect(page.locator('.cover img')).toHaveAttribute('src', /lake-/)
  await picker.focus()
  await page.keyboard.press('Enter')
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('radio')).toHaveCount(6)
  await focus('素墨')
  await page.keyboard.press('ArrowRight')
  await focus('暖纸')
  await page.keyboard.press('ArrowDown')
  await focus('陶茶')
  await page.keyboard.press('ArrowUp')
  await focus('暖纸')
  await page.keyboard.press('End')
  await focus('烟玫')
  await page.keyboard.press('Home')
  await focus('素墨')
  await page.keyboard.press('ArrowLeft')
  await focus('烟玫')
  await page.keyboard.press('Escape')
  await expect(picker).toBeFocused()
  await expect(root).toHaveAttribute('data-palette', 'rose')
  await expect(page.locator('h1')).toHaveText(article)
  await picker.click()
  await palette('雾蓝').click()
  await button('浅色').click()
  await expect(root).toHaveAttribute('data-theme', 'day')
  await expect(root).toHaveAttribute('data-palette', 'mist')
  // The article heading can be under the open menu. Click outside it in the list.
  await page.locator('.collection-title h2').click()
  await expect(panel).toHaveCount(0)
  await page.reload()
  await expect(root).toHaveAttribute('data-palette', 'mist')
  await expect(root).toHaveAttribute('data-theme', 'day')
  await expect(page.locator('.cover img')).toHaveAttribute('src', /lake-/)
  await button('切换到深色模式').click()
  await expect(root).toHaveAttribute('data-theme', 'night')
  await expect(root).toHaveAttribute('data-palette', 'mist')
  await page.reload()
  await picker.click()
  await focus('雾蓝')
  await expect(button('深色')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Tab')
  await expect(panel).toHaveCount(0)
})

test('themes keep folder colours, active article, scroll position and reading preferences', async ({
  page,
  nativeLog,
}) => {
  const { button, palette, picker, root } = ui(page)
  const tints = () =>
    page
      .locator('.side .folder-row stop:last-child')
      .evaluateAll((els) => els.map((e) => e.getAttribute('stop-color')))
  const choices = await tints()
  // Read the starter guide first. No progress is stored for a link-only entry.
  const scroller = page.locator('.reader-scroll')
  const guideY = await scroller.evaluate((el) => {
    el.scrollTop = 110
    return el.scrollTop
  })
  expect(guideY).toBeGreaterThan(30)
  await picker.click()
  await palette('松青').click()
  await page.keyboard.press('Escape')
  expect(await scroller.evaluate((el) => el.scrollTop)).toBe(guideY)
  await button('更多操作').click()
  await page.locator('.menuitem').filter({ hasText: '粘贴正文' }).click()
  await page
    .getByLabel('正文', { exact: true })
    .fill('离线阅读进度复验。把不同段落放到同一篇测试文章中。\n\n'.repeat(40))
  await button('保存').click()
  await expect(page.locator('article')).toContainText('离线阅读进度复验')
  const pos = await page.locator('.reader-scroll').evaluate((el) => {
    el.scrollTop = (el.scrollHeight - el.clientHeight) * 0.36
    return el.scrollTop
  })
  expect(pos).toBeGreaterThan(30)
  await picker.click()
  await palette('陶茶').click()
  await page.keyboard.press('Escape')
  expect(await page.locator('.reader-scroll').evaluate((el) => el.scrollTop)).toBe(pos)
  const db = new DatabaseSync(nativeLog.database, { readOnly: true })
  try {
    await expect
      .poll(() => db.prepare("SELECT progress FROM items WHERE title LIKE '%Symphony%'").get()?.progress)
      .toBe(36)
  } finally {
    db.close()
  }
  await page.reload()
  await expect(page.locator('.picked .row-button')).toContainText('Symphony')
  await expect
    .poll(() =>
      page
        .locator('.reader-scroll')
        .evaluate((el) => Math.round((el.scrollTop * 100) / (el.scrollHeight - el.clientHeight))),
    )
    .toBe(36)
  await expect(root).toHaveAttribute('data-palette', 'apricot')
  await button('文件夹总览').click()
  await expect(page.locator('.case-sheet strong')).toHaveCount(3)
  await picker.click()
  await palette('烟玫').click()
  await button('深色').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.folder-shelf')).toBeVisible()
  expect(await tints()).toEqual(choices)
  await button('打开文件夹 研究观察').click()
  await expect(page.locator('.row-button')).toHaveCount(4)
  await expect(root).toHaveAttribute('data-palette', 'rose')
  await expect(root).toHaveAttribute('data-theme', 'night')
  await button('阅读设置').click()
  await button('无封面').click()
  await page.keyboard.press('Escape')
  await button('主题配色').click()
  await palette('松青').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.cover')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.picked .row-button')).toBeVisible()
  await expect.poll(tints).toEqual(choices)
  await expect(page.locator('.cover')).toHaveCount(0)
})

test('compact Mac and Windows title bars keep the palette chooser usable with reduced motion', async ({
  page,
  browserName,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 820, height: 565 })
  const { button, picker, panel, palette, root } = ui(page)
  for (const platform of ['windows', 'mac']) {
    await page.goto('/?test-frame=' + platform)
    await expect(page.locator('.picked')).toBeVisible()
    await picker.hover()
    await expect
      .poll(() =>
        picker
          .locator('svg')
          .evaluate((el) => el.getAnimations({ subtree: true }).some((a) => a.playState === 'running')),
      )
      .toBe(false)
    await picker.click()
    await expect(panel).toBeVisible()
    const box = await panel.boundingBox()
    expect(box!.x).toBeGreaterThan(8)
    expect(box!.x + box!.width).toBeLessThan(814)
    expect(box!.y + box!.height).toBeLessThan(563)
    const tiny = await panel
      .getByRole('radio')
      .evaluateAll((els) =>
        els.some((el) => el.clientWidth < 44 || el.clientHeight < 44 || el.scrollWidth > el.clientWidth + 1),
      )
    expect(tiny).toBeFalsy()
    await palette('暖纸').click()
    await button('深色').click()
    await expect(root).toHaveAttribute('data-theme', 'night')
    await expect(root).toHaveAttribute('data-palette', 'paper')
    await page.mouse.move(312, 42)
    await page.waitForTimeout(170)
    await page.screenshot({ path: '.build/palette-small-' + platform + '-' + browserName + '.png' })
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    await button('切换到浅色模式').click()
    await expect(root).toHaveAttribute('data-theme', 'day')
    await button('笔记').hover()
    const animated = await page
      .locator('.reader-tabs,.shelf-link,.rail-toggle')
      .evaluateAll((els) =>
        els.some((e) => e.getAnimations({ subtree: true }).some((a) => a.playState === 'running')),
      )
    expect(animated).toBeFalsy()
  }
})

function measurePairs() {
  // Read resolved CSS colours from this browser, including its color-mix implementation.
  // The 1px canvas is only an sRGB converter for the computed colour, not the UI.
  const pixel = document.createElement('canvas')
  pixel.height = pixel.width = 1
  const ctx = pixel.getContext('2d', { willReadFrequently: true })!
  const probe = document.createElement('span')
  probe.hidden = true
  document.body.appendChild(probe)
  function luminance(value: string) {
    if (value.startsWith('--')) {
      probe.style.color = 'var(' + value + ')'
      value = getComputedStyle(probe).color
    }
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = value
    ctx.fillRect(0, 0, 1, 1)
    const data = ctx.getImageData(0, 0, 1, 1).data
    if (data[3] !== 255) throw Error('A background is required for ' + value)
    const [r, g, b] = [data[0], data[1], data[2]].map((v) => {
      const n = v / 255
      return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  function colour(selector: string) {
    return getComputedStyle(document.querySelector<HTMLElement>(selector)!).color
  }
  const pairs: [string, string, string, number][] = [
    ['primary text', colour('.prose'), '--paper', 4.5],
    ['selected navigation', colour('.nav-item.chosen'), '--highlight', 4.5],
    ['normal navigation', colour('.nav-item:not(.chosen)'), '--bg', 4.5],
    ['reading tab', colour('.reader-tabs button[aria-pressed=true]'), '--travel', 4.5],
    ['unselected tab', colour('.reader-tabs button[aria-pressed=false]'), '--soft', 4.5],
    ['caption', colour('.cached'), '--paper', 4.5],
    ['selected item label', colour('.picked .row-topic'), '--tint', 4.5],
    ['palette name', colour('.palette-grid button[aria-checked=true]'), '--tint', 4.5],
    ['header button top', colour('.create-button'), '--button', 4.5],
    ['header button base', colour('.create-button'), '--button-end', 4.5],
    ['secondary', '--muted', '--bg', 4.5],
    ['search hint', '--faint', '--paper', 4.5],
    ['toast action', '--float-link', '--float-bg', 4.5],
    ['active drag', '--accent', '--highlight', 4.5],
    ['icon', colour('.rail-toggle'), '--bg', 3],
    ['focus ring', '--focus', '--highlight', 3],
    ['button outline', '--focus', '--panel', 3],
    ['star control', '--icon', '--soft', 3],
  ]
  const measurements = pairs.map(([name, fg, bg, min]) => {
    const a = luminance(fg),
      b = luminance(bg)
    return { name, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), min }
  })
  probe.remove()
  return measurements
}

test('six palettes in light and dark pass measured contrast checks and match their samples', async ({
  page,
  browserName,
}) => {
  const { root, palette, picker, button } = ui(page)
  await page.goto('/?test-frame=windows')
  await expect(page.locator('.prose')).toBeVisible()
  const checks: { mode: string; theme: string; ratio: number; name: string; min: number }[] = []
  const distinct = new Set<string>()
  for (const [mode, title] of [
    ['day', '浅色'],
    ['night', '深色'],
  ]) {
    for (const [theme, name] of palettes) {
      await picker.click()
      await button(title).click()
      await palette(name).click()
      await page.mouse.move(417, 55)
      await expect(root).toHaveAttribute('data-palette', theme)
      await expect(root).toHaveAttribute('data-theme', mode)
      await expect(palette(name)).toBeChecked()
      await expect(root).not.toHaveClass(/recolour/)
      const pair = await palette(name)
        .locator('.palette-preview')
        .evaluate((el) => {
          const bg = (e: Element) => getComputedStyle(e).backgroundColor
          return [
            bg(el),
            bg(document.documentElement),
            document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
          ]
        })
      expect(pair[0]).toBe(pair[1])
      expect(pair[2]).toBe(pair[1])
      distinct.add(pair[0]!)
      await page.waitForTimeout(115)
      for (const c of await page.evaluate(measurePairs)) {
        checks.push({ mode, theme, ...c })
      }
      if ((mode === 'day' && theme === 'graphite') || (mode === 'night' && theme === 'sage')) {
        await page.waitForTimeout(380)
        await page.screenshot({ path: '.build/picker-' + mode + '-' + browserName + '.png' })
      }
      await page.keyboard.press('Escape')
      await expect(picker).toHaveAttribute('aria-expanded', 'false')
      await page.locator('.wordmark').click({ position: { x: 10, y: 14 } })
      await page.mouse.move(435, 43)
      if (browserName === 'chromium' || theme === 'paper') {
        await page.waitForTimeout(235)
        await page.screenshot({ path: '.build/colour-' + mode + '-' + theme + '-' + browserName + '.png' })
      }
    }
  }
  expect(distinct.size).toBe(12)
  expect(checks).toHaveLength(216)
  expect(checks.filter((m) => m.ratio < m.min)).toEqual([])
  for (const min of [4.5, 3]) {
    const lowest = checks.filter((c) => c.min === min).sort((a, b) => a.ratio - b.ratio)[0]
    console.log(
      browserName +
        ' minimum ' +
        min +
        ' = ' +
        lowest.ratio.toFixed(3) +
        ' ' +
        lowest.theme +
        ' ' +
        lowest.mode +
        ' ' +
        lowest.name,
    )
  }
})
