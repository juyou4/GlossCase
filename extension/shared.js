// Shared between the isolated content script, the popup and the MV3 worker.
// Only canonical, public-format X permalinks leave the tab. No cookies or network calls.
;(() => {
  const sites = new Set([
    'x.com',
    'www.x.com',
    'mobile.x.com',
    'twitter.com',
    'www.twitter.com',
    'mobile.twitter.com',
  ])
  function isX(raw) {
    try {
      const u = new URL(raw)
      return u.protocol === 'https:' && !u.port && !u.username && !u.password && sites.has(u.hostname)
    } catch {
      return false
    }
  }
  function permalink(raw) {
    if (!isX(raw)) return null
    const { pathname } = new URL(raw)
    const post = pathname.match(
      /^\/(?:(i)\/web|([A-Za-z0-9_]{1,15}))\/status(?:es)?\/(\d{1,28})(?:\/(?:photo\/\d+|video\/\d+|article|analytics|quotes|likes))?\/?$/,
    )
    if (post) {
      const user = post[2] || 'i'
      return {
        key: 'x:' + post[3],
        url: 'https://x.com/' + user + '/status/' + post[3],
        user: user === 'i' ? '' : user,
        article: false,
      }
    }
    const article = pathname.match(/^\/([A-Za-z0-9_]{1,15})\/(articles?)\/(\d{1,28})\/?$/)
    if (!article) return null
    return {
      key: 'x-article:' + article[3],
      url: 'https://x.com/' + article[1] + '/' + article[2] + '/' + article[3],
      user: article[1] === 'i' ? '' : article[1],
      article: true,
    }
  }
  const clean = (s) => (typeof s === 'string' ? s.replace(/\0/g, '').trim() : '')
  const line = (s, limit) => Array.from(clean(s).replace(/\s+/g, ' ')).slice(0, limit).join('')
  function normalize(input) {
    const match = permalink(input?.url)
    if (!match || !['button', 'bookmark'].includes(input.via)) return null
    const author = /^[a-zA-Z0-9_]{1,15}$/.test(input.author || '') ? input.author : match.user
    const body = clean(input.body)
    const summary = line(input.summary || body, 620)
    const title =
      line(input.title, 180) ||
      line(summary, 78) ||
      (author ? '@' + author : 'X') + ' · ' + (match.article ? '文章 ' : '帖子 ') + match.key.split(':')[1]
    // Never represent a clipped article as a complete offline copy.
    return {
      v: 1,
      op: 'capture',
      via: input.via,
      url: match.url,
      author,
      title,
      summary,
      article: match.article || input.article === true,
      body: Array.from(body).length <= 50000 ? body : '',
    }
  }
  const labels = {
    added: '已加入待读清单',
    existing: '已在待读清单',
    archived: '已读过，保留在归档中',
    trash: '已在回收站，请在 GlossCase 中恢复',
    pending: '暂未连接，已留在浏览器待同步',
    invalid: '请打开一篇 X 文章或帖子',
    failed: '保存失败，点扩展图标重试',
    missing: '请刷新 X 页面后再试',
    full: '待同步内容已满，请先连接 GlossCase',
  }
  globalThis.GlossCaseX = Object.freeze({ isX, permalink, normalize, line, labels })
})()
