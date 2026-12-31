// Runs in Chrome's isolated world, only on the X websites in manifest.json.
;(() => {
  const { isX, permalink, normalize, line, labels } = globalThis.GlossCaseX
  if (!isX(location.href)) return
  const postSelector = '[data-testid="tweet"]'
  const articleSelector = '[data-testid="twitterArticleReadView"],[data-testid="articleReadView"]'
  const bookmarkSelector = '[data-testid="bookmark"],[data-testid="removeBookmark"],[data-testid="unbookmark"]'
  const controls = new WeakMap()
  const pending = new Map()
  const inFlight = new Map()
  const candidates = new Set()
  let timer, notification
  const text = (node) => (node?.innerText || node?.textContent || '').trim()
  const first = (root, sel) =>
    [...root.querySelectorAll(sel)].find(
      (el) =>
        (!el.closest(postSelector) || el.closest(postSelector) === root) &&
        !el.closest('[data-testid="quoteTweet"],[data-testid="quotedTweet"]'),
    )
  function ownArticle(root) {
    return root.matches(articleSelector) ? root : first(root, articleSelector)
  }
  // On the long-form page, X can render the action bar next to the article
  // instead of inside it. Never associate controls from replies or a feed.
  function separateBar(column) {
    if (!column || !permalink(location.href)) return null
    const article = column.querySelector(articleSelector)
    if (!article || article.closest(postSelector)) return null
    const actions = [...column.querySelectorAll(bookmarkSelector)].filter(
      (node) => !node.closest(postSelector + ',' + articleSelector + ',[data-testid="quoteTweet"]'),
    )
    return actions.length === 1 ? { article, bookmark: actions[0] } : null
  }
  function linkFor(root) {
    const time = first(root, '[data-testid="User-Name"] a[href] time') || first(root, 'a[href] time')
    const timed = permalink(time?.closest('a')?.href)
    if (timed) return timed
    const own = first(root, '[data-testid="User-Name"] a[href*="/status/"],a[href$="/analytics"]')
    const status = permalink(own?.href)
    if (status) return status
    // The expanded article sometimes has a standalone view, without a tweet time.
    if (ownArticle(root)) {
      const here = permalink(location.href)
      if (here) return here
    }
    const preview = first(root, 'a[href*="/i/article/"],a[href*="/i/articles/"]')
    if (preview) return permalink(preview.href)
    if (root === document.querySelector(postSelector)) return permalink(location.href)
    return null
  }
  function articleBody(read) {
    if (!read) return ''
    const body =
      read.querySelector(
        '[data-testid="twitterArticleBody"],[data-testid="longformRichTextComponent"],[data-contents="true"],.public-DraftEditor-content',
      ) || read
    const blocks = body.querySelectorAll('[data-block="true"]')
    const lines = blocks.length ? blocks : body.querySelectorAll('p,h2,h3,li,pre,blockquote')
    if (lines.length)
      return [...lines]
        .filter((el) => !el.closest('button,[role="group"],[data-testid="tweet"] [data-testid="tweet"]'))
        .map(text)
        .filter(Boolean)
        .join('\n\n')
    return body !== read || !read.matches(articleSelector) ? text(body) : ''
  }
  function collect(root, via, forced) {
    const record = forced || linkFor(root)
    if (!record) return null
    const read = ownArticle(root)
    const titleNode = first(
      root,
      '[data-testid="twitter-article-title"],[data-testid="twitterArticleTitle"],[data-testid="articleTitle"],[data-testid="twitterArticleReadView"] h1,[data-testid="articleReadView"] h1',
    )
    const title = text(titleNode)
    const post = first(root, '[data-testid="tweetText"]')
    const content = text(post)
    const full = articleBody(
      read || (titleNode && first(root, '[data-testid="twitterArticleBody"],.public-DraftEditor-content')),
    )
    const clipped = first(
      root,
      '[data-testid="tweet-text-show-more-link"],[data-testid="showMore"],[data-testid="tweetText"] a[href$="/article"]',
    )
    const card = first(
      root,
      '[data-testid="card.wrapper"],[data-testid="card.layoutLarge.media"],[data-testid="twitterArticlePreview"]',
    )
    const summary = content || text(card) || full
    const author =
      record.user || text(first(root, '[data-testid="User-Name"]')).match(/@([A-Za-z0-9_]{1,15})/)?.[1] || ''
    const body = clipped ? '' : full || (title || card || record.article ? '' : content)
    const heading =
      title ||
      line(
        text(card)
          .split('\n')
          .filter((s) => s.length >= 5)
          .sort((a, b) => b.length - a.length)[0],
        110,
      ) ||
      line(summary.split('\n').find(Boolean), 80)
    return normalize({
      via,
      url: record.url,
      title: heading,
      summary,
      body,
      author,
      article: !!(titleNode || read || card?.matches('[data-testid="twitterArticlePreview"]')),
    })
  }
  function lookup(key) {
    for (const root of document.querySelectorAll(postSelector)) {
      if (linkFor(root)?.key === key) return root
    }
    const article = document.querySelector(articleSelector)
    if (article && !article.closest(postSelector) && permalink(location.href)?.key === key) return article
    return null
  }
  function notify(status) {
    if (status === 'off' || !labels[status]) return
    notification?.remove()
    clearTimeout(timer)
    const node = document.createElement('span')
    node.setAttribute('data-glosscase-notice', '')
    const shadow = node.attachShadow({ mode: 'open' })
    const style = document.createElement('style')
    style.textContent =
      ':host{all:initial;position:fixed;bottom:max(30px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);z-index:2147483646;pointer-events:none;max-width:calc(100vw - 34px);width:max-content}div{font:500 14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;display:flex;gap:10px;align-items:center;background:#172139;color:#fff;padding:12px 17px;border-radius:16px;box-shadow:0 4px 24px #0b132540}b{font-size:13px;color:#b9ceff}@media(prefers-reduced-motion:no-preference){div{animation:enter .18s ease-out}@keyframes enter{from{transform:translateY(6px);opacity:0}}}'
    const div = document.createElement('div')
    div.setAttribute('role', 'status')
    const brand = document.createElement('b')
    brand.textContent = 'GlossCase'
    div.append(brand, labels[status])
    shadow.append(style, div)
    document.documentElement.append(node)
    notification = node
    timer = setTimeout(() => node.remove(), status === 'added' || status === 'existing' ? 2100 : 4000)
  }

  function paint(root, key, status) {
    const control = controls.get(root)
    if (!control || control.key !== key) return
    const { button } = control
    const success = status === 'added' || status === 'existing'
    const label = labels[status] || '添加到 GlossCase 待读'
    button.title = label
    button.setAttribute('aria-label', label)
    button.dataset.state = success ? 'saved' : status
    button.disabled = status === 'busy'
    button.setAttribute('aria-busy', String(status === 'busy'))
  }
  async function deliver(item, root) {
    if (!item) return { status: 'invalid' }
    const { key } = permalink(item.url)
    if (inFlight.has(key)) return inFlight.get(key)
    const job = (async () => {
      if (item.via === 'button') paint(root, key, 'busy')
      let status = 'failed'
      try {
        const reply = await chrome.runtime.sendMessage({ type: 'save', item })
        status = reply?.status || 'failed'
      } catch {
        status = 'missing'
      }
      if (status !== 'off') {
        paint(root, key, status)
        notify(status)
      }
      return { status }
    })()
    inFlight.set(key, job)
    try {
      return await job
    } finally {
      inFlight.delete(key)
    }
  }
  function mount(root, anchor, link, standalone = false) {
    const previous = controls.get(root)
    if (previous && previous.key === link.key && previous.slot.isConnected && previous.anchor === anchor) return
    previous?.slot.remove()
    const slot = document.createElement('span')
    slot.setAttribute('data-glosscase', standalone ? 'article' : 'post')
    const shadow = slot.attachShadow({ mode: 'open' })
    const style = document.createElement('style')
    style.textContent =
      ':host{all:initial;display:inline-flex;align-items:center;flex:0 0 auto;vertical-align:middle;margin:0 1px;position:relative;color:inherit}button{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:32px;height:32px;margin:0;padding:0;border:0;outline-offset:2px;border-radius:50%;color:inherit;background:transparent;cursor:pointer;transition:color .16s,background-color .16s,transform .16s;touch-action:manipulation}button:focus-visible{outline:2px solid #6784ee}button:hover{background:#7794fa26;color:#5570dc}button:active{transform:scale(.89)}svg{height:20px;width:20px;display:block;overflow:visible}path{transform-origin:50% 55%;transition:transform .18s,opacity .16s}button:hover .leaf{transform:translateY(-1.8px)}.check,[data-state="saved"] .plus{opacity:0}[data-state="saved"]{color:#278262;background:#37b28a19}[data-state="saved"] .check{opacity:1}[data-state="pending"],[data-state="failed"]{color:#bd701c;background:#f39f4022}[data-state="busy"]{opacity:.55;cursor:wait}:host([data-glosscase="article"]){margin:10px 0;display:flex;justify-content:flex-start}:host([data-glosscase="article"]) button{border-radius:18px;background:#637bea1d;color:#5773d7;gap:6px;width:auto;padding:0 14px;font:600 13px/1.4 system-ui,sans-serif}@media(max-width:500px){button{width:26px;height:30px}svg{width:18px;height:18px}}@media(prefers-color-scheme:dark){button:hover{color:#9bb4ff}[data-state="saved"]{color:#63d5b0}:host([data-glosscase="article"]) button{color:#a5bcff}}@media(prefers-reduced-motion:reduce){button,path{transition:none}button:active,button:hover .leaf{transform:none}}'
    const button = document.createElement('button')
    button.type = 'button'
    // Static paths only. No page-provided HTML is inserted into the document.
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('aria-hidden', 'true')
    for (const [cls, d] of [
      ['leaf', 'M5 10V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v5'],
      ['pocket', 'M3 10c3.3 0 5.4 2 9 2s5.7-2 9-2v6.5A4.5 4.5 0 0 1 16.5 21h-9A4.5 4.5 0 0 1 3 16.5Z'],
      ['plus', 'M12 14.5V19M9.75 16.75h4.5'],
      ['check', 'm9 16.4 2.1 2.1 4-4.2'],
    ]) {
      const path = document.createElementNS(svg.namespaceURI, 'path')
      for (const [k, v] of Object.entries({
        class: cls,
        d,
        stroke: 'currentColor',
        'stroke-width': '1.7',
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round',
        fill: 'none',
      }))
        path.setAttribute(k, v)
      svg.append(path)
    }
    button.append(svg)
    if (standalone) button.append('加入 GlossCase 待读')
    shadow.append(style, button)
    button.addEventListener('click', (e) => {
      e.stopPropagation()
      e.preventDefault()
      if (!e.isTrusted) return
      const item = collect(root, 'button')
      if (!item || permalink(item.url)?.key !== link.key) {
        schedule(root)
        notify('missing')
        return
      }
      void deliver(item, root)
    })
    button.addEventListener('pointerdown', (e) => e.stopPropagation())
    if (standalone) anchor.after(slot)
    else {
      const group = anchor.closest('[role="group"]')
      let position = anchor
      if (group && root.contains(group)) {
        while (position.parentElement && position.parentElement !== group) position = position.parentElement
      }
      position.after(slot)
    }
    controls.set(root, { key: link.key, slot, anchor, button })
    paint(root, link.key, 'ready')
  }
  function inspect(root) {
    if (!root.isConnected) return
    const own = root.closest(postSelector)
    if (own && own !== root) return
    const link = linkFor(root)
    if (!link) {
      controls.get(root)?.slot.remove()
      return
    }
    const bookmark = first(root, bookmarkSelector)
    const bar = bookmark || first(root, '[data-testid="like"],[data-testid="unlike"],[data-testid="reply"]')
    if (bar) {
      mount(root, bar, link)
      return
    }
    const article = ownArticle(root)
    const title = article?.querySelector(
      'h1,[data-testid="twitter-article-title"],[data-testid="twitterArticleTitle"],[data-testid="articleTitle"]',
    )
    if (title) mount(root, title, link, true)
  }
  let frame = 0
  function schedule(root) {
    if (!root) return
    candidates.add(root)
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0
        for (const el of candidates) inspect(el)
        candidates.clear()
      })
  }
  function scan(el) {
    if (
      !(el instanceof Element) ||
      el.hasAttribute('data-glosscase') ||
      el.hasAttribute('data-glosscase-notice')
    )
      return
    const root = el.closest(postSelector) || el.closest(articleSelector)
    if (root) {
      schedule(root)
      return
    }
    for (const entry of el.querySelectorAll(postSelector + ',' + articleSelector)) schedule(entry)
  }
  const observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'attributes') {
        schedule(r.target.closest(postSelector) || r.target.closest(articleSelector))
      } else {
        for (const el of r.addedNodes) scan(el)
        if (
          r.removedNodes.length &&
          [...r.removedNodes].some((el) => el.nodeType === 1 && el.hasAttribute('data-glosscase'))
        ) {
          schedule(r.target.closest(postSelector) || r.target.closest(articleSelector))
        }
      }
    }
  })
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['href', 'data-testid'],
  })
  scan(document.documentElement)
  addEventListener('popstate', () => scan(document.documentElement))
  addEventListener('pageshow', () => scan(document.documentElement))

  function bookmarked(element) {
    return (
      !!element &&
      (['removeBookmark', 'unbookmark'].includes(element.dataset.testid) ||
        element.getAttribute('aria-pressed') === 'true' ||
        /remove (?:from )?bookmarks?|移除书签|取消书签|從書籤移除/i.test(
          element.getAttribute('aria-label') || '',
        ))
    )
  }
  // A page load, a synthetic click or an unbookmark never starts a sync.
  // Wait for the same post's control to settle into the bookmarked state.
  document.addEventListener(
    'click',
    (event) => {
      if (!event.isTrusted || event.button !== 0 || !(event.target instanceof Element)) return
      const bookmark = event.target.closest(bookmarkSelector)
      if (!bookmark) return
      const inside = bookmark.closest(postSelector) || bookmark.closest(articleSelector)
      const column = !inside && bookmark.closest('[data-testid="primaryColumn"],main')
      const separate = !inside && separateBar(column)
      const root = inside || (separate?.bookmark === bookmark && separate.article)
      if (!root) return
      const record = linkFor(root)
      if (!record) return
      const { key } = record
      const previous = pending.get(key)
      if (previous) {
        clearInterval(previous)
        pending.delete(key)
      }
      if (bookmarked(bookmark)) return
      const snapshot = collect(root, 'bookmark')
      if (!snapshot) return
      const start = Date.now()
      let since = 0
      const interval = setInterval(() => {
        const current = root.isConnected && linkFor(root)?.key === key ? root : lookup(key)
        const updated = separate && separateBar(column)
        const selected =
          current &&
          bookmarked(updated?.article === current ? updated.bookmark : first(current, bookmarkSelector))
        const now = Date.now()
        if (!selected) since = 0
        else if (!since) since = now
        if ((since && now - since >= 260) || now - start > 5500) {
          clearInterval(interval)
          pending.delete(key)
          if (since && now - since >= 260) void deliver(snapshot, current)
        }
      }, 85)
      pending.set(key, interval)
    },
    true,
  )

  chrome.runtime.onMessage.addListener((msg, sender, respond) => {
    if (sender.id !== chrome.runtime.id || !['describe-current', 'capture-current'].includes(msg?.type))
      return false
    const record = permalink(location.href)
    if (msg.type === 'describe-current') {
      respond(record ? { url: record.url, title: line(document.title, 160) } : null)
      return false
    }
    if (!record || record.key !== msg.key) {
      respond({ status: 'invalid' })
      return false
    }
    const root = lookup(record.key)
    // A valid permalink is enough when X changes its page layout. Save the
    // active page title and URL only, never text from an unrelated reply.
    const item = root
      ? collect(root, 'button', record)
      : normalize({ via: 'button', url: record.url, title: document.title.replace(/\s*\/\s*X$/, '') })
    void deliver(item, root).then(respond)
    return true
  })
})()
