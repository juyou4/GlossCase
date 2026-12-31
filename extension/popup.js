const { permalink, line, labels } = globalThis.GlossCaseX
const el = (id) => document.getElementById(id)
const send = (type, data = {}) => chrome.runtime.sendMessage({ type, ...data })
const say = (message) => {
  el('feedback').textContent = message
  el('feedback').hidden = !message
}
function pending(n) {
  el('pending').hidden = !n
  el('pending-title').textContent = n + ' 条待同步'
}
async function refresh() {
  const { connected, syncBookmarks, count } = await send('state')
  el('connection').dataset.state = connected ? 'ready' : 'offline'
  el('connection').querySelector('span').textContent = connected ? '已连接本机' : '未连接'
  el('problem').hidden = !!connected
  el('sync').checked = !!syncBookmarks
  el('sync').disabled = typeof syncBookmarks !== 'boolean'
  pending(count)
}
async function load() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  let page = tab
  if (tab?.id && !tab.url) {
    try {
      page = await chrome.tabs.sendMessage(tab.id, { type: 'describe-current' }, { frameId: 0 })
    } catch {}
  }
  const record = permalink(page?.url)
  if (record) {
    el('intro').hidden = true
    el('current').hidden = false
    el('kind').textContent =
      (record.user ? '@' + record.user + ' · ' : '') + (record.article ? 'X 文章' : '当前帖子')
    el('heading').textContent = line(page.title?.replace(/\s*\/\s*X$/, ''), 140) || record.url
    el('save').onclick = async () => {
      el('save').disabled = true
      try {
        let response
        try {
          response = await chrome.tabs.sendMessage(
            tab.id,
            { type: 'capture-current', key: record.key },
            { frameId: 0 },
          )
        } catch {}
        if (!response || response.status === 'missing') response = await send('current', { key: record.key })
        say(labels[response?.status] || labels.failed)
        await refresh()
      } catch {
        say(labels.failed)
      } finally {
        el('save').disabled = false
      }
    }
  }
  await refresh()
}
el('sync').onchange = async () => {
  const enabled = el('sync').checked
  el('sync').disabled = true
  try {
    const res = await send('sync', { enabled })
    if (res?.status !== 'ok') throw Error()
    say(enabled ? '下次在 X 网页添加书签时会同步。' : '书签同步已关闭，仍可点纸袋加入待读。')
  } catch {
    el('sync').checked = !enabled
    say('设置未保存，请重试。')
  } finally {
    el('sync').disabled = false
  }
}
el('connection').onclick = () => void refresh().catch(() => say(labels.failed))
el('retry').onclick = async () => {
  el('retry').disabled = true
  try {
    const result = await send('retry')
    const parts = [
      result.saved && result.saved + ' 条已同步',
      result.archived && result.archived + ' 条保留归档',
      result.trash && result.trash + ' 条保留在回收站',
      result.invalid && result.invalid + ' 条链接无效',
      result.count && result.count + ' 条仍未送达',
    ].filter(Boolean)
    say(parts.join(' · ') || '没有待同步内容')
    await refresh()
  } catch {
    say(labels.failed)
  } finally {
    el('retry').disabled = false
  }
}
el('discard').onclick = async () => {
  if (!confirm('清空浏览器中尚未送达的内容？已保存的文章和 X 书签不受影响。')) return
  const response = await send('discard')
  if (response?.count === 0) {
    pending(0)
    say('已清空待同步内容。')
  }
}
void load().catch(() => say('无法检查连接，请重新打开扩展。'))
