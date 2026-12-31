// MV3 end-to-end test. A fresh test profile renders local examples at mocked
// X URLs. All page requests are intercepted. No sign-in or live bookmarks.
import { chromium, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { createHash, randomUUID } from 'node:crypto'
import { cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'

if (process.platform !== 'win32')
  throw Error('This native registration test requires Windows. Run npm test on other platforms.')
const executablePath = process.env.GLOSSCASE_EXTENSION_CHROME || chromium.executablePath()
const host = resolve(process.env.GLOSSCASE_EXTENSION_HOST || 'target/release/glosscase-x.exe')
assert(existsSync(host), 'Build glosscase-x before testing')
assert(existsSync(executablePath), 'Install Playwright Chromium or provide GLOSSCASE_EXTENSION_CHROME')
const root = resolve('.build')
mkdirSync(root, { recursive: true })
const tmp = mkdtempSync(join(root, 'x-bridge-'))
const lib = join(tmp, 'library')
const dbPath = join(lib, 'glosscase.sqlite3')
const ext = join(tmp, 'extension')
cpSync(resolve('extension'), ext, { recursive: true })
const manifest = JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8'))
const id = createHash('sha256')
  .update(Buffer.from(manifest.key, 'base64'))
  .digest('hex')
  .slice(0, 32)
  .split('')
  .map((n) => String.fromCharCode(97 + parseInt(n, 16)))
  .join('')
const origin = 'chrome-extension://' + id + '/'
const name = 'org.glosscase.test_' + randomUUID().replaceAll('-', '')
const config = join(tmp, name + '.json')
const hostManifest = JSON.stringify({
  name,
  description: 'Disposable GlossCase browser test',
  path: host,
  type: 'stdio',
  allowed_origins: [origin],
})
const workerFile = join(ext, 'worker.js')
const source = readFileSync(workerFile, 'utf8')
assert.equal(source.split("'org.glosscase.x'").length, 2)
writeFileSync(workerFile, source.replace("'org.glosscase.x'", JSON.stringify(name)))
writeFileSync(config, hostManifest)
console.log('Test directory', tmp)
function registration(install) {
  const code = String.raw`
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$name=$env:GC_TEST_HOST
$path=$env:GC_TEST_CONFIG
if($name -notmatch '^org\.glosscase\.test_[a-f0-9]{32}$'){throw 'unsafe test name'}
foreach ($vendor in @('Google\ChromeForTesting','Google\Chrome','Chromium')){
  $key="HKCU:\Software\$vendor\NativeMessagingHosts\$name"
  if($env:GC_OPERATION -eq 'install'){
    if(Test-Path -LiteralPath $key){throw 'refuse to overwrite an existing key'}
    $null=New-Item -Path $key -Force
    Set-Item -LiteralPath $key -Value $path
  }elseif(Test-Path -LiteralPath $key){
    $testKey=Get-Item -LiteralPath $key
    if($testKey.GetValue('') -cne $path -or $testKey.ValueCount -ne 1 -or $testKey.SubKeyCount -ne 0){throw 'foreign key'}
    Remove-Item -LiteralPath $key
    if(Test-Path -LiteralPath $key){throw 'temporary registration remains'}
  }
}`
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-OutputFormat',
      'Text',
      '-EncodedCommand',
      Buffer.from(code, 'utf16le').toString('base64'),
    ],
    {
      windowsHide: true,
      stdio: 'pipe',
      env: {
        ...process.env,
        GC_TEST_HOST: name,
        GC_TEST_CONFIG: config,
        GC_OPERATION: install ? 'install' : 'remove',
      },
    },
  )
}

const longID = '2123456789012345678'
function post(num, body, state = 'bookmark', extras = '') {
  return (
    '<article data-testid="tweet" id="p' +
    num +
    '"><div data-testid="User-Name"><b>设计手记</b> @designnotes · <a href="/designnotes/status/' +
    num +
    '?s=20"><time>20 分钟</time></a></div>' +
    '<div data-testid="tweetText">' +
    body +
    '</div>' +
    extras +
    '<div role="group"><span><button data-testid="reply" type="button">回复</button></span><span><button data-testid="like" type="button">喜欢</button></span><span><button type="button" data-testid="' +
    state +
    '"><b>书签</b></button></span><span><button>分享</button></span></div></article>'
  )
}
const pageHtml =
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>一篇文章 / X</title><style>body{margin:0 auto;width:min(96%,600px);font:16px/1.6 system-ui;background:#fff;color:#18212e}article{border-bottom:1px solid #dedede;padding:18px}a{color:inherit;text-decoration:none}button{font:14px system-ui;color:inherit;background:none;padding:6px;border:0;cursor:pointer}[role="group"]{display:flex;align-items:center;justify-content:space-between;color:#596578;margin-top:8px} [data-testid="tweetText"]{margin:6px 0;font-size:16px}[data-testid=removeBookmark]{color:#1878c6}</style><main>' +
  post(longID, '值得慢慢读的文章<br>引用 https://github.com/openai/symphony') +
  post('2002', '另外一条帖子') +
  post('3003', '早已收藏的旧书签', 'removeBookmark') +
  post('4004', '长文预览', 'bookmark', '<a data-testid="tweet-text-show-more-link">显示更多</a>') +
  post('5005', '原生按钮没有确认') +
  post('6006', '用户取消了书签') +
  post('7007', '以后同步') +
  post(
    '8008',
    '引用别人的帖子',
    'bookmark',
    '<div data-testid="quoteTweet"><a href="/quoted/status/99"><time>引用</time></a><span data-testid="tweetText">不要错收</span></div>',
  ) +
  '</main><script>document.addEventListener("click",event=>{const button=event.target.closest("button[data-testid]");if(!button||!["bookmark","removeBookmark"].includes(button.dataset.testid))return;const id=button.closest("article").id;if(id==="p5005")return;const next=button.cloneNode(true);next.dataset.testid=button.dataset.testid==="bookmark"?"removeBookmark":"bookmark";button.replaceWith(next);if(id==="p6006")setTimeout(()=>next.dataset.testid="bookmark",120)})</script></html>'
const expanded =
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>深入理解本地工具 / X</title><div data-testid="twitterArticleReadView"><h1 data-testid="twitter-article-title">深入理解本地工具</h1><div data-contents="true"><div data-block="true">第一段</div><div data-block="true">第二段与引用 https://github.com/openai/symphony</div></div></div></html>'
let context
const records = () => {
  if (!existsSync(dbPath)) return []
  const sqlite = new DatabaseSync(dbPath, { readOnly: true })
  try {
    return sqlite
      .prepare('SELECT canonical,kind,title,body,summary,hidden,star,stage FROM items ORDER BY id')
      .all()
  } finally {
    sqlite.close()
  }
}
async function registerContext() {
  const ctx = await chromium.launchPersistentContext(join(tmp, 'profile'), {
    executablePath,
    channel: 'chromium',
    headless: true,
    locale: 'zh-CN',
    viewport: { width: 800, height: 730 },
    env: { ...process.env, GLOSSCASE_DATA_DIR: lib },
    args: [
      '--disable-extensions-except=' + ext,
      '--load-extension=' + ext,
      '--disable-background-networking',
      '--no-first-run',
    ],
  })
  context = ctx
  await ctx.route('**/*', (route) => {
    const url = route.request().url()
    if (url === 'https://x.com/home' || url === 'https://x.com/designnotes/status/' + longID)
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: pageHtml })
    if (url === 'https://x.com/i/article/9009')
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: expanded })
    if (url === 'https://x.com/i/article/9010')
      return route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: expanded
          .replace(
            '<div data-testid="twitterArticleReadView">',
            '<main><div data-testid="twitterArticleReadView">',
          )
          .replace(
            '</html>',
            '<button data-testid="bookmark" aria-pressed="false" onclick="this.setAttribute(\'aria-pressed\',\'true\')">收下长文</button>' +
              post('9020', '一条不应收录的回复') +
              '</main></html>',
          ),
      })
    if (url === 'https://x.com/notes/status/9011')
      return route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body:
          '<!doctype html><meta charset="utf-8"><title>只有链接和标题 / X</title><main>' +
          post('9021', '其他人的回复') +
          '</main>',
      })
    if (url.startsWith(origin)) return route.continue()
    return route.abort()
  })
  const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker', { timeout: 10000 }))
  assert.equal(worker.url(), origin + 'worker.js')
  const reply = await worker.evaluate(
    (name) => chrome.runtime.sendNativeMessage(name, { v: 1, op: 'ping' }),
    name,
  )
  console.log('Native host ping', reply)
  assert.equal(reply.status, 'ready')
  assert.equal(reply.custom, true, 'Do not submit any test data to the normal profile')
  return worker
}

try {
  registration(true)
  const worker = await registerContext()
  const page = context.pages()[0]
  page.setDefaultTimeout(5000)
  const pageErrors = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log('Test page console', msg.text().slice(0, 200))
  })
  await page.goto('https://x.com/home')
  const controls = page.locator('[data-glosscase="post"]')
  const capture = (num) => page.locator('#p' + num + ' [data-glosscase] button')
  const bookmark = (num) => page.locator('#p' + num + ' [data-testid="bookmark"] b')
  await expect(controls).toHaveCount(8)
  await page.waitForTimeout(350)
  assert.equal(records().length, 0)
  await page.locator('#p3003 [data-testid="removeBookmark"]').click()
  await bookmark('5005').click()
  await bookmark('6006').click()
  await page.evaluate(() => document.querySelector('#p2002 [data-testid="bookmark"]').click())
  await page.waitForTimeout(600)
  assert.equal(records().length, 0)
  await page.locator('#p2002 [data-testid="removeBookmark"]').click()
  await expect(bookmark('2002')).toBeVisible()
  console.log('Passive scroll, unbookmark, simulated click, failed and rolled-back bookmark created nothing')
  const start = Date.now()
  await bookmark(longID).click()
  await expect(capture(longID)).toHaveAttribute('data-state', 'saved')
  console.log('Confirmed bookmark to committed row in local fixture, ms', Date.now() - start)
  assert.equal(records().length, 1)
  assert.equal(records()[0].canonical, 'x:' + longID)
  assert.equal(records()[0].title, '值得慢慢读的文章')
  assert.match(records()[0].body, /github.com\/openai\/symphony/)
  await page.screenshot({ path: join(tmp, 'bookmark.png') })
  await capture(longID).click()
  await expect(page.getByRole('status')).toContainText('已在待读清单')
  assert.equal(records().length, 1)
  await capture('4004').click()
  await expect(capture('4004')).toHaveAttribute('data-state', 'saved')
  assert.equal(records()[1].body, '')
  assert.equal(records()[1].summary, '长文预览')
  await capture('8008').click()
  await expect(capture('8008')).toHaveAttribute('data-state', 'saved')
  assert.equal(records()[2].canonical, 'x:8008')
  await page.evaluate(() => {
    let t = document.querySelector('#p8008')
    t.querySelector('time').parentElement.href = '/author/status/8888'
    t.querySelector('[data-testid="tweetText"]').textContent = '复用节点的新内容'
  })
  await expect(capture('8008')).toHaveAttribute('data-state', 'ready')
  await capture('8008').click()
  await expect(capture('8008')).toHaveAttribute('data-state', 'saved')
  assert.equal(records()[3].canonical, 'x:8888')
  assert.equal(records()[3].title, '复用节点的新内容')
  console.log('Post button, dedup, clipped text, quoted post and virtual list recycling OK')
  const popup = await context.newPage()
  await popup.goto(origin + 'popup.html')
  await expect(popup.locator('#connection')).toHaveAttribute('data-state', 'ready')
  await expect(popup.locator('#sync')).toBeChecked()
  await expect(popup.locator('#sync')).toBeEnabled()
  await popup.screenshot({
    path: join(tmp, 'connected.png'),
    clip: { x: 0, y: 0, width: 342, height: await popup.locator('body').evaluate((el) => el.scrollHeight) },
  })
  await popup.locator('#sync').uncheck()
  await expect(popup.locator('#feedback')).toContainText('已关闭')
  await page.bringToFront()
  await bookmark('2002').click()
  await page.waitForTimeout(620)
  assert.equal(records().length, 4)
  await capture('2002').click()
  await expect(capture('2002')).toHaveAttribute('data-state', 'saved')
  assert.equal(records().length, 5)
  await popup.bringToFront()
  await popup.locator('#sync').check()
  await expect(popup.locator('#feedback')).toContainText('下次')
  // Temporarily point only the test host at a missing file.
  writeFileSync(config, JSON.stringify({ ...JSON.parse(hostManifest), path: join(tmp, 'missing.exe') }))
  await page.bringToFront()
  await bookmark('7007').click()
  await expect(capture('7007')).toHaveAttribute('data-state', 'pending')
  await expect.poll(() => worker.evaluate(() => chrome.action.getBadgeText({}))).toBe('1')
  assert.equal(records().length, 5)
  await popup.bringToFront()
  await popup.reload()
  await expect(popup.locator('#pending-title')).toContainText('1 条待同步')
  await expect(popup.locator('#problem')).toBeVisible()
  writeFileSync(config, hostManifest)
  await popup.locator('#retry').click()
  await expect(popup.locator('#feedback')).toContainText('1 条已同步')
  await expect(popup.locator('#pending')).toBeHidden()
  assert.equal(records().length, 6)
  assert.deepEqual(await worker.evaluate(async () => (await chrome.storage.local.get('outbox')).outbox), {})
  console.log('Browser popup preference, unavailable host, visible outbox, retry and clear OK')
  await page.bringToFront()
  await page.goto('https://x.com/i/article/9009')
  const standalone = page.locator('[data-glosscase="article"] button')
  await standalone.click()
  await expect(standalone).toHaveAttribute('data-state', 'saved')
  assert.equal(records().length, 7)
  assert.equal(records()[6].title, '深入理解本地工具')
  assert.equal(records()[6].kind, 'article')
  assert.match(records()[6].body, /第一段\n\n第二段/)
  // Open the real popup as a background extension page. Its active tab is
  // the X article, so this exercises the toolbar workflow without UI hooks.
  await page.bringToFront()
  const opening = context.waitForEvent('page', { timeout: 8500 })
  await worker.evaluate(async () => {
    await chrome.tabs.create({ url: chrome.runtime.getURL('popup.html'), active: false })
  })
  const toolbar = await opening
  await expect(toolbar.locator('#current')).toBeVisible()
  await expect(toolbar.locator('#heading')).toContainText('深入理解本地工具')
  await toolbar.bringToFront()
  await toolbar.locator('#save').click()
  await expect(toolbar.locator('#feedback')).toContainText('已在待读清单')
  await expect(toolbar.locator('#save')).toBeEnabled()
  await toolbar.screenshot({
    path: join(tmp, 'current.png'),
    clip: { x: 0, y: 0, width: 342, height: await toolbar.locator('body').evaluate((el) => el.scrollHeight) },
  })
  await toolbar.close()
  await page.bringToFront()
  await page.goto('https://x.com/designnotes/status/' + longID)
  await expect(capture(longID)).toBeVisible()
  await page.evaluate(() => document.querySelector('[data-glosscase]').remove())
  await expect(capture(longID)).toBeVisible()
  await page.evaluate(() => {
    const root = document.querySelector('[data-testid="tweet"]')
    root.querySelector('[data-testid="tweetText"]').remove()
    root
      .querySelector('[role="group"]')
      .insertAdjacentHTML(
        'beforebegin',
        '<div data-testid="twitterArticleReadView"><h1>完整长文</h1><div data-contents="true"><div data-block="true">展开全文后的第一段</div></div></div>',
      )
  })
  await capture(longID).click()
  await expect(capture(longID)).toHaveAttribute('data-state', 'saved')
  assert.equal(records().length, 7)
  assert.equal(records()[0].kind, 'article')
  assert.match(records()[0].body, /github.com\/openai\/symphony/)
  console.log(
    'Toolbar sends the current article, DOM repairs the button and a richer snapshot preserves prior text',
  )
  assert.equal(records().filter((item) => item.star || item.hidden || item.stage !== 'later').length, 0)
  assert.deepEqual(pageErrors, [])
  const sqlite = new DatabaseSync(dbPath, { readOnly: true })
  try {
    assert.equal(sqlite.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
    assert.equal(sqlite.prepare('SELECT count(*) n FROM library_only').get().n, 0)
    assert.equal(sqlite.prepare('SELECT count(*) n FROM origins WHERE reason=?').get('X 书签').n, 2)
  } finally {
    sqlite.close()
  }
  console.log('Standalone long article + 7/7 queue memberships, native SQLite integrity OK')
  await page.goto('https://x.com/notes/status/9011')
  const fallbackOpened = context.waitForEvent('page', { timeout: 8500 })
  await worker.evaluate(async () => {
    await chrome.tabs.create({ url: chrome.runtime.getURL('popup.html'), active: false })
  })
  const fallback = await fallbackOpened
  await expect(fallback.locator('#heading')).toHaveText('只有链接和标题')
  await fallback.bringToFront()
  await fallback.locator('#save').click()
  await expect(fallback.locator('#feedback')).toContainText('已加入待读清单')
  await expect(fallback.locator('#save')).toBeEnabled()
  assert.equal(records()[7].canonical, 'x:9011')
  assert.equal(records()[7].title, '只有链接和标题')
  assert.equal(records()[7].body, '')
  await fallback.close()
  await page.bringToFront()
  await page.goto('https://x.com/i/article/9010')
  await expect(standalone).toBeVisible()
  writeFileSync(config, JSON.stringify({ ...JSON.parse(hostManifest), path: join(tmp, 'missing.exe') }))
  await page.getByRole('button', { name: '收下长文' }).click()
  await expect(standalone).toHaveAttribute('data-state', 'pending')
  assert.deepEqual(
    await worker.evaluate(async () => Object.keys((await chrome.storage.local.get('outbox')).outbox)),
    ['x-article:9010'],
  )
  assert.equal(records().length, 8)
  await context.close()
  writeFileSync(config, hostManifest)
  const restarted = await registerContext()
  await expect.poll(() => records().length, { timeout: 8000 }).toBe(9)
  assert.equal(records()[8].canonical, 'x-article:9010')
  assert.match(records()[8].body, /第一段\n\n第二段/)
  await expect.poll(() => restarted.evaluate(() => chrome.action.getBadgeText({}))).toBe('')
  assert.deepEqual(await restarted.evaluate(async () => (await chrome.storage.local.get('outbox')).outbox), {})
  console.log(
    'Toolbar link-only fallback, separate long-form action bar, no reply leakage and automatic retry after a browser restart OK',
  )
} catch (error) {
  if (context)
    for (const [i, tab] of context.pages().entries()) {
      try {
        await tab.screenshot({ path: join(tmp, 'error-' + i + '.png'), timeout: 2400 })
      } catch {}
    }
  throw error
} finally {
  try {
    if (context) await context.close()
  } finally {
    registration(false)
  }
}
