import redirects from '../crates/library/verified-links.json' with { type: 'json' }
import type { Entry, Source, Kind } from './model.ts'

export const knownSites: Record<string, string> = {
  'openai.com': 'OpenAI',
  'anthropic.com': 'Anthropic',
  'claude.com': 'Claude',
  'github.com': 'GitHub',
  'cursor.com': 'Cursor',
  'developers.googleblog.com': 'Google Developers',
  'deepmind.google': 'Google DeepMind',
  'google.com': 'Google',
  'cloud.google.com': 'Google Cloud',
  'dora.dev': 'Google DORA',
  'arxiv.org': 'arXiv',
  'bestblogs.dev': 'BestBlogs',
  'x.com': 'X',
  'twitter.com': 'X',
  'simonwillison.net': 'Simon Willison',
  'huggingface.co': 'Hugging Face',
  'mitchellh.com': 'Mitchell Hashimoto',
  'addyosmani.com': 'Addy Osmani',
  'doi.org': 'DOI',
  'openreview.net': 'OpenReview',
  'dujian.net': '读见',
}
export function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    return ''
  }
}
export function brand(url: string) {
  const host = hostOf(url)
  return knownSites[host] || knownSites[host.split('.').slice(-2).join('.')] || host
}
function isX(host: string) {
  return /(^|\.)(x\.com|twitter\.com|fxtwitter\.com|vxtwitter\.com|fixupx\.com)$/.test(host)
}
function textLabel(s: string) {
  return s
    .replace(/[*_#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 280)
}
function trimLink(value: string) {
  let s = value
    .trim()
    .replace(/&amp;/g, '&')
    .replace(/[。；，、：！？”’》〉」』】…,;:!?'"*~]+$/u, '')
  for (const [l, r] of [
    ['(', ')'],
    ['[', ']'],
    ['（', '）'],
    ['{', '}'],
  ]) {
    while (s.endsWith(r) && s.split(r).length > s.split(l).length) s = s.slice(0, -1)
  }
  return s.replace(/[.。]+$/, '')
}
export function canonical(value: string): { key: string; url: string; kind: Kind; title: string } | null {
  try {
    const s = trimLink(value)
    const link = new URL(s)
    if (!['http:', 'https:'].includes(link.protocol) || link.username || link.password) return null
    const host = hostOf(s)
    if (
      !host.includes('.') ||
      /^(?:localhost|127\.|10\.|192\.168\.|0\.)/.test(host) ||
      /\.(?:local|localhost|lan|internal)$/.test(host)
    )
      return null
    const status = link.pathname.match(/\/status(?:es)?\/(\d+)/)
    if (isX(host)) {
      const article = link.pathname.match(/^\/(?:i|[a-z0-9_]{1,15})\/articles?\/([0-9]{1,28})\/?$/i)
      if (article)
        return {
          key: 'x-article:' + article[1],
          kind: 'article',
          url: 'https://x.com' + link.pathname.replace(/\/$/, ''),
          title: 'X · 文章 ' + article[1],
        }
      if (!status) return null
      const user = link.pathname.split('/')[1] || 'i'
      return {
        key: 'x:' + status[1],
        kind: 'post',
        url: 'https://x.com/' + user + '/status/' + status[1],
        title: (user === 'i' ? 'X' : '@' + user) + ' · 帖子 ' + status[1],
      }
    }
    const ar = link.pathname.match(/^\/(?:pdf|abs|html)\/(.+)$/)
    if ((host === 'arxiv.org' || host === 'export.arxiv.org') && ar) {
      const id = ar[1].replace(/\.pdf$/i, '')
      return {
        key: 'arxiv:' + id.replace(/v\d+$/, '').toLowerCase(),
        kind: 'paper',
        url: 'https://arxiv.org/abs/' + id,
        title: 'arXiv · ' + id,
      }
    }
    if (host === 'doi.org' || host === 'dx.doi.org')
      return {
        key: 'doi:' + link.pathname.toLowerCase(),
        kind: 'paper',
        url: 'https://doi.org' + link.pathname,
        title: 'DOI · ' + link.pathname.slice(1),
      }
    for (const key of [...link.searchParams.keys()]) {
      if (
        /^(?:utm_.*|fbclid|gclid|msclkid|spm|igshid)$/i.test(key) ||
        (host === 'bestblogs.dev' && key === 'entry')
      )
        link.searchParams.delete(key)
    }
    const exact = (redirects as Record<string, string>)[link.origin + link.pathname]
    if (exact) link.href = exact + link.search + link.hash
    const url = link.href
    if (!/^#[/!]/.test(link.hash)) link.hash = ''
    const slug = link.pathname.split('/').filter(Boolean).pop() || ''
    let label = slug
    try {
      label = decodeURIComponent(slug)
    } catch {
      /* keep the address */
    }
    const title = /[-_]|[^\x00-\x7F]/.test(label)
      ? label.replace(/[-_]/g, ' ').replace(/\.(html?|pdf)$/i, '')
      : brand(url)
    return {
      key: link.href,
      kind: /\.pdf$/i.test(link.pathname) || host === 'openreview.net' ? 'paper' : 'article',
      url,
      title: title || host,
    }
  } catch {
    return null
  }
}

export type Candidate = Entry & { key: string; kind: Kind }
// Repository citations are common in pasted AI replies. Keep them available
// for opt-in without suppressing articles on GitHub Pages, Docs or the blog.
export function isGitHubReference(url: string) {
  const host = hostOf(url)
  return (
    host === 'github.com' ||
    /^(?:gist|raw|codeload|api|objects|ssh|gist-raw)\.github\.com$/.test(host) ||
    /(^|\.)githubusercontent\.com$/.test(host)
  )
}

export function captureLinks(rows: Candidate[]) {
  const reading = rows.filter((row) => !isGitHubReference(row.url))
  return { reading, skipped: rows.length - reading.length }
}

export function candidates(rows: Entry[]): Candidate[] {
  const map = new Map<string, Candidate>()
  for (const row of rows) {
    const info = canonical(row.url)
    if (!info) continue
    const old = map.get(info.key)
    const generic =
      /^(?:(?:x|twitter)\s*(?:原帖|帖子|链接|原文)?|原帖|帖子|原文|阅读原文|查看原文|阅读更多|详情|链接|点击这里|来源|参考(?:资料|链接)?|website|here|source|link|read more|article|pdf|doi|arxiv|\[?\d+\]?)(?:\s*\d+)?$/i
    const explicit =
      !!row.title.trim() &&
      !/^https?:\/\//i.test(row.title) &&
      row.title !== row.url &&
      !generic.test(row.title.trim())
    if (old && (!old.autoTitle || !explicit)) continue
    map.set(info.key, {
      ...row,
      ...info,
      title: explicit ? row.title.trim() : info.title,
      site: row.site || brand(info.url),
      autoTitle: !explicit,
    })
  }
  return [...map.values()]
}

// Rich clipboard is read as text and anchor destinations only. No foreign HTML enters the UI.
export function scan(text: string, anchors: Entry[] = []): Candidate[] {
  const list: Entry[] = [...anchors]
  const references = new Map<string, string>()
  for (const m of text.matchAll(/^\s*\[([^\]]+)\]:\s*<?(https?:\/\/[^\s>]+)/gim))
    references.set(m[1].toLowerCase(), trimLink(m[2]))
  for (const m of text.matchAll(/\[([^\]\n]+)\]\[([^\]]*)\]/g)) {
    const url = references.get((m[2] || m[1]).toLowerCase())
    if (url) list.push({ url, title: textLabel(m[1]) })
  }
  const pattern =
    /(?:https?:\/\/|www\.)[^\s<>"“”\x60\u3000，。；、【】《》]+|(?:arxiv\s*[:：]\s*)\d{4}\.\d{4,5}(?:v\d+)?|\b10\.\d{4,9}\/[^\s<>"\x60，。；、]+/gi
  for (const m of text.matchAll(pattern)) {
    const before = text.slice(Math.max(0, (m.index || 0) - 300), m.index)
    const md = before.match(/\[([^\]\n]+)\]\(\s*<?$/)
    const plain = before.match(/(?:^|\n)\s*(?:[-*•]|\d+[.、])?\s*([^\n]{3,85}?)\s*(?:[：:]|\s[—–-])\s*$/)
    const title = textLabel(md?.[1] || plain?.[1] || '')
    let url = trimLink(m[0])
    if (/^www\./i.test(url)) url = 'https://' + url
    else if (/^arxiv/i.test(url)) url = 'https://arxiv.org/abs/' + url.replace(/^arxiv\s*[:：]\s*/i, '')
    else if (/^10\./.test(url)) url = 'https://doi.org/' + url
    list.push({ url, title })
  }
  return candidates(list)
}

export function fromHtml(html: string): Entry[] {
  const template = document.createElement('template')
  template.innerHTML = html
  return [...template.content.querySelectorAll('a[href]')].map((a) => ({
    url: a.getAttribute('href') || '',
    title: textLabel(a.textContent || ''),
  }))
}
export function fromSavory(text: string): Candidate[] {
  // Preserve IDs that exceed Number.MAX_SAFE_INTEGER, including numeric JSON exports.
  const data = JSON.parse(
    text.replace(/("(?:tweet_?id|status_?id|id|rest_id|id_str)"\s*:\s*)(\d{16,})(?=\s*[,}])/gi, '$1"$2"'),
  )
  const rows: Entry[] = []
  const visit = (v: unknown, depth = 0) => {
    if (!v || typeof v !== 'object' || depth > 14) return
    if (Array.isArray(v)) {
      v.forEach((c) => visit(c, depth + 1))
      return
    }
    const x = v as Record<string, any>
    const id = x.tweet_id || x.tweetId || x.statusId || x.id_str || x.rest_id || x.id
    const author = x.user?.screen_name || x.author?.userName || x.screen_name || x.username || 'i'
    const body = String(x.full_text || x.fullText || x.text || x.content || '')
    const link = String(x.tweetUrl || x.tweet_url || x.url || x.link || x.permalink || '')
    const valid = canonical(link)
    const synthetic = id && /^\d{12,24}$/.test(String(id)) && (body || x.tweetId || x.tweet_id)
    if (valid?.kind === 'post' || synthetic) {
      rows.push({
        url: valid?.kind === 'post' ? link : 'https://x.com/' + author + '/status/' + id,
        title: body.slice(0, 90),
        body,
      })
      return
    }
    Object.values(x).forEach((c) => visit(c, depth + 1))
  }
  visit(data)
  return candidates(rows)
}
export function parseOpml(text: string): Source[] {
  const d = new DOMParser().parseFromString(text, 'application/xml')
  if (d.querySelector('parsererror') || !d.querySelector('opml')) throw Error('无法识别 OPML 文件')
  const seen = new Set<string>()
  return [...d.querySelectorAll('outline[xmlUrl],outline[xmlurl]')].flatMap((x) => {
    const url = x.getAttribute('xmlUrl') || x.getAttribute('xmlurl') || ''
    if (seen.has(url) || !canonical(url)) return []
    seen.add(url)
    return [
      {
        name: x.getAttribute('title') || x.getAttribute('text') || brand(url),
        url,
        group: x.parentElement?.getAttribute('text') || '导入的订阅',
      },
    ]
  })
}
