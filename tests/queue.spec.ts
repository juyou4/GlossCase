import { test, expect } from './fixture'
import type { Page } from '@playwright/test'
import { DatabaseSync } from 'node:sqlite'

const repo = 'https://github.com/openai/symphony'
const sample = [
  '[Building self-improving tax agents with Codex](https://openai.com/index/tax-agents-example/)',
  '[Symphony WORKFLOW.md](' + repo + '/blob/main/WORKFLOW.md)',
  '[Symphony SPEC.md](' + repo + '/blob/main/SPEC.md)',
  '[Symphony 仓库](' + repo + ')',
  '[The components of agent memory](https://www.anthropic.com/engineering/agent-memory-example)',
].join('\n')

function controls(page: Page) {
  const btn = (name: string) => page.getByRole('button', { name, exact: true })
  const modal = page.getByRole('dialog')
  const add = modal.getByRole('button', { name: /^加入待读/ })
  const input = page.getByLabel('粘贴内容', { exact: true })
  const toggle = page.locator('.github-option input')
  const kind = page.locator('.collection h2')
  const rows = page.locator('.row-button')
  return { btn, modal, add, input, toggle, kind, rows }
}

test('pasted citations only save the two articles by default, including after switching the GitHub option', async ({
  page,
  nativeLog,
  browserName,
}) => {
  const { btn, add, input, toggle, kind, rows } = controls(page)
  await btn('向待读清单添加内容').click()
  await input.fill(sample)
  await expect(toggle).not.toBeChecked()
  await expect(page.locator('.github-option')).toContainText('GitHub（3）')
  await expect(page.locator('.capture-row')).toHaveCount(2)
  await expect(add).toHaveText('加入待读 2 条')
  await toggle.check()
  await expect(page.locator('.capture-row')).toHaveCount(5)
  await expect(add).toHaveText('加入待读 5 条')
  await toggle.uncheck()
  await expect(page.locator('.capture-row')).toHaveCount(2)
  await page.locator('.checkbox input').uncheck()
  await page.mouse.move(50, 50)
  await page.waitForTimeout(360)
  await page.screenshot({ path: '.build/ui042/mix-' + browserName + '.png' })
  await add.click()
  await expect(kind).toHaveText('待读清单')
  await expect(rows).toHaveCount(15)
  await expect(page.locator('h1')).toHaveText('Building self-improving tax agents with Codex')
  await expect(btn('The components of agent memory')).toBeVisible()
  await btn('全部内容').click()
  await expect(rows).toHaveCount(15)
  const db = new DatabaseSync(nativeLog.database, { readOnly: true })
  try {
    expect(db.prepare('SELECT count(*) n FROM items WHERE url LIKE ?').get(repo + '%')?.n).toBe(0)
    expect(db.prepare("SELECT count(*) n FROM items WHERE url LIKE '%-example%'").get()?.n).toBe(2)
  } finally {
    db.close()
  }
})

test('repository-only input cannot be submitted accidentally, deliberate inclusion still works', async ({
  page,
  browserName,
}) => {
  const { btn, modal, add, input, toggle, kind, rows } = controls(page)
  await page.setViewportSize({ width: 820, height: 565 })
  await btn('向待读清单添加内容').click()
  await input.fill(repo)
  await expect(page.locator('.skip-hint')).toBeVisible()
  await expect(add).toBeDisabled()
  await expect(btn('仅存文库')).toBeDisabled()
  await input.press('Control+Enter')
  await expect(modal).toBeVisible()
  await expect(rows).toHaveCount(13)
  await toggle.check()
  await expect(add).toBeEnabled()
  await input.fill(repo + '/blob/main/SPEC.md')
  await expect(toggle).not.toBeChecked()
  await expect(add).toBeDisabled()
  await page.waitForTimeout(350)
  await page.screenshot({ path: '.build/ui042/only-' + browserName + '.png' })
  await toggle.check()
  await page.getByLabel('收藏标题').fill('手动保留的规范')
  await page.locator('.checkbox input').uncheck()
  await expect(add).toBeInViewport()
  await add.click()
  await expect(kind).toHaveText('待读清单')
  await expect(rows).toHaveCount(14)
  await expect(page.locator('h1')).toHaveText('手动保留的规范')
  await expect(page.locator('.origins')).toContainText('手动添加')
})

test('articles and chats can share a body, star, leave and rejoin the queue independently', async ({
  page,
  nativeLog,
  browserName,
}) => {
  const { btn, input, add, kind, rows } = controls(page)
  const body = '讨论纪要\n\n保留段落和引用 ' + repo + '\n\nhttps://example.org/topic'
  await btn('添加待读').click()
  await btn('文章正文').click()
  await page.getByLabel('文章标题', { exact: true }).fill('一篇本地文章')
  await input.fill(body)
  await page.getByLabel('归入文件夹').selectOption({ label: '工程实践' })
  await expect(page.locator('.capture-row,.github-option')).toHaveCount(0)
  await add.click()
  await expect(kind).toHaveText('待读清单')
  await expect(page.locator('h1')).toHaveText('一篇本地文章')
  await expect(page.locator('article')).toContainText(repo)
  await expect(rows).toHaveCount(14)
  await btn('更多新建方式').click()
  await btn('保存对话').click()
  await input.fill(body)
  await page.getByLabel('对话标题').fill('我的研究对话')
  await page.getByLabel('归入文件夹').selectOption({ label: '工程实践' })
  await btn('仅存文库').click()
  await expect(kind).toHaveText('全部内容')
  await expect(page.locator('h1')).toHaveText('我的研究对话')
  await expect(rows).toHaveCount(15)
  await expect(btn('加入待读')).toBeVisible()
  await btn('加星标').click()
  await expect(btn('取消星标')).toBeVisible()
  await btn('已加星标').click()
  await expect(rows).toHaveCount(1)
  await expect(page.locator('h1')).toHaveText('我的研究对话')
  await expect(btn('加入待读')).toBeVisible()
  await page.mouse.move(60, 40)
  await page.waitForTimeout(350)
  await page.screenshot({ path: '.build/ui042/chat-' + browserName + '.png' })
  await btn('加入待读').click()
  await expect(page.locator('.queue-state')).toHaveText('已在待读')
  await btn('待读清单').click()
  await expect(rows).toHaveCount(15)
  await btn('我的研究对话').click()
  await btn('更多操作').click()
  await btn('移出待读').click()
  await expect(rows).toHaveCount(14)
  await expect(btn('我的研究对话')).toHaveCount(0)
  await btn('已读归档').click()
  await expect(rows).toHaveCount(0)
  await btn('已加星标').click()
  await expect(btn('我的研究对话')).toBeVisible()
  await expect(btn('加入待读')).toBeVisible()
  await btn('取消星标').click()
  await expect(rows).toHaveCount(0)
  await btn('全部内容').click()
  await expect(rows).toHaveCount(15)
  const db = new DatabaseSync(nativeLog.database, { readOnly: true })
  try {
    const results = db.prepare('SELECT kind,folder,stage,star,body FROM items WHERE url=? ORDER BY id').all('')
    expect(results.map((r) => ({ ...r }))).toEqual(
      ['article', 'chat'].map((kind) => ({ kind, folder: '工程实践', stage: 'later', star: 0, body })),
    )
  } finally {
    db.close()
  }
})

test('drag a saved chat onto the queue, keep its original folder and protect archived duplicates', async ({
  page,
  browserName,
}) => {
  const { btn, input, add, kind, rows } = controls(page)
  const body = '我的对话里有 ' + repo
  async function openChat() {
    await btn('添加待读').click()
    await btn('整段对话').click()
    await page.getByLabel('对话标题').fill('讨论目录')
    await input.fill(body)
  }
  await openChat()
  await page.getByLabel('归入文件夹').selectOption({ label: '研究观察' })
  await btn('仅存文库').click()
  await expect(kind).toHaveText('全部内容')
  await expect(page.locator('h1')).toHaveText('讨论目录')
  await expect(btn('讨论目录')).toHaveAttribute('data-queued', 'false')
  const src = (await btn('讨论目录').boundingBox())!
  const dst = (await btn('待读清单').boundingBox())!
  await page.mouse.move(src.x + src.width / 2, src.y + src.height / 2)
  await page.mouse.down()
  await page.mouse.move(dst.x + 23, dst.y + dst.height / 2, { steps: 10 })
  await expect(page.locator('.drag-guide')).toContainText('松开加入待读清单')
  await expect(btn('待读清单')).toHaveClass(/folder-over/)
  await page.screenshot({ path: '.build/ui042/drag-' + browserName + '.png' })
  await page.mouse.up()
  await expect(btn('讨论目录')).toHaveAttribute('data-queued', 'true')
  await expect(page.locator('.meta-folder')).toHaveText('研究观察')
  await page.reload()
  await expect(page.locator('h1')).toHaveText('讨论目录')
  await expect(rows).toHaveCount(14)
  await btn('标为已读').first().click()
  await expect(rows).toHaveCount(13)
  await openChat()
  await add.click()
  await expect(kind).toHaveText('全部内容')
  await expect(page.locator('h1')).toHaveText('讨论目录')
  await expect(page.locator('.queue-state')).toHaveText('放回待读')
  await page.locator('.queue-state').click()
  await expect(page.locator('.queue-state')).toHaveText('已在待读')
  await btn('待读清单').click()
  await expect(rows).toHaveCount(14)
  await expect(btn('讨论目录')).toHaveCount(1)
})

test('the chat filter opens capture in conversation mode and repeated saves report no new items', async ({
  page,
}) => {
  const { btn, input, add, rows, kind } = controls(page)
  const body = '对话里的参考文献 ' + repo
  await btn('对话').click()
  await btn('添加待读').click()
  await page.getByLabel('对话标题').fill('重复的讨论')
  await input.fill(body)
  await input.press('Control+Enter')
  await expect(page.locator('h1')).toHaveText('重复的讨论')
  await expect(kind).toHaveText('待读清单')
  await expect(rows).toHaveCount(14)
  await btn('对话').click()
  await expect(rows).toHaveCount(1)
  await btn('向待读清单添加内容').click()
  await expect(page.getByLabel('对话标题')).toBeVisible()
  await input.fill(body)
  await add.click()
  await expect(page.locator('.toast')).toContainText('1 条已在待读清单中')
  await expect(rows).toHaveCount(14)
  await expect(page.locator('h1')).toHaveText('重复的讨论')
})

test('CSV imports filter repository references and external links dropped on the queue have no implied folder', async ({
  page,
}) => {
  const { btn, input, toggle, add, rows } = controls(page)
  await btn('添加待读').click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'list.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('URL,Title\n' + repo + ',仓库\nhttps://author.github.io/post,个人博客'),
  })
  await expect(toggle).not.toBeChecked()
  await expect(page.getByLabel('收藏标题')).toHaveValue('个人博客')
  await add.click()
  await expect(page.locator('h1')).toHaveText('个人博客')
  await btn('工程实践').click()
  const queue = btn('待读清单')
  for (const event of ['dragover', 'drop']) {
    await queue.evaluate((el, type) => {
      const dt = new DataTransfer()
      dt.setData('text/plain', '[产品博客](https://github.blog/post)')
      el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }))
    }, event)
  }
  await expect(input).toHaveValue(/产品博客/)
  await expect(page.getByLabel('归入文件夹')).toHaveValue('')
  await add.click()
  await expect(rows).toHaveCount(15)
  await expect(page.locator('h1')).toHaveText('产品博客')
})
