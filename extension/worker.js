importScripts('shared.js')
const { isX, permalink, normalize } = globalThis.GlossCaseX
const HOST = 'org.glosscase.x'
const POPUP = chrome.runtime.getURL('popup.html')
const accepted = new Set(['added', 'existing', 'archived', 'trash', 'invalid'])
const access = chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })

// Serialize updates across tabs. The outbox lives only in this browser profile;
// confirmed captures are immediately removed and never retained as a history.
let tail = Promise.resolve()
function serialized(fn) {
  const task = tail.then(fn)
  tail = task.catch(() => {})
  return task
}
async function settings() {
  await access
  return chrome.storage.local.get({ syncBookmarks: true, outbox: {} })
}
async function native(message) {
  try {
    const reply = await chrome.runtime.sendNativeMessage(HOST, message)
    return typeof reply?.status === 'string' ? reply.status : 'failed'
  } catch {
    return 'failed'
  }
}
async function badge(outbox) {
  const n = Object.keys(outbox).length
  await chrome.action.setBadgeBackgroundColor({ color: '#9D5110' })
  await chrome.action.setBadgeText({ text: n ? String(n) : '' })
}
async function savePending(outbox) {
  await chrome.storage.local.set({ outbox })
  await badge(outbox)
}
async function send(input) {
  const data = normalize(input)
  if (!data) return { status: 'invalid' }
  const { syncBookmarks, outbox } = await settings()
  if (data.via === 'bookmark' && !syncBookmarks) return { status: 'off' }
  const key = permalink(data.url).key
  const previous = outbox[key]
  if (previous?.body && !data.body) data.body = previous.body
  const status = await native(data)
  if (accepted.has(status)) {
    if (previous) {
      delete outbox[key]
      await savePending(outbox)
    }
    return { status }
  }
  if (!previous && Object.keys(outbox).length >= 24) return { status: 'full' }
  outbox[key] = data
  await savePending(outbox)
  return { status: 'pending' }
}

async function retry() {
  const { outbox } = await settings()
  const counts = { saved: 0, archived: 0, trash: 0, invalid: 0 }
  for (const [key, raw] of Object.entries(outbox)) {
    const data = normalize(raw)
    const status = data ? await native(data) : 'invalid'
    if (!accepted.has(status)) break
    counts[status === 'added' || status === 'existing' ? 'saved' : status]++
    delete outbox[key]
    await savePending(outbox)
  }
  return { ...counts, count: Object.keys(outbox).length }
}

async function popup(message) {
  switch (message.type) {
    case 'state': {
      const { syncBookmarks, outbox } = await settings()
      const connected = (await native({ v: 1, op: 'ping' })) === 'ready'
      await badge(outbox)
      return { connected, syncBookmarks, count: Object.keys(outbox).length }
    }
    case 'sync':
      if (typeof message.enabled !== 'boolean') return { status: 'invalid' }
      await access
      await chrome.storage.local.set({ syncBookmarks: message.enabled })
      return { status: 'ok' }
    case 'retry':
      return retry()
    case 'discard':
      await savePending({})
      return { count: 0 }
    case 'current': {
      // Fallback for an already-open tab without a content script. Chrome
      // grants activeTab only when the user opens this extension's popup.
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
      if (!tab?.url || permalink(tab.url)?.key !== message.key) return { status: 'invalid' }
      return send({ via: 'button', url: tab.url, title: tab.title?.replace(/\s*\/\s*X$/, '') })
    }
    default:
      return { status: 'invalid' }
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || !message) return false
  const ownPopup = sender.url === POPUP
  const fromX = sender.tab && sender.frameId === 0 && isX(sender.url)
  if (!ownPopup && !(fromX && message.type === 'save')) return false
  serialized(() => (ownPopup ? popup(message) : send(message.item))).then(respond, () =>
    respond({ status: 'failed' }),
  )
  return true
})
// An unpacked extension can be loaded after the browser's startup event.
// Resume once per worker lifetime, including that late-start case. The
// startup listener also wakes the worker if no X tab is open.
let resumed = false
function resume() {
  if (resumed) return
  resumed = true
  void serialized(async () => {
    const { outbox } = await settings()
    if (Object.keys(outbox).length) {
      await retry()
      await badge((await settings()).outbox)
    }
  }).catch(() => {
    resumed = false
  })
}
chrome.runtime.onStartup.addListener(resume)
resume()
