import { invoke } from '@tauri-apps/api/core'
import { canonical } from './parsing'
import { articleBlocks } from './blocks'
import notebookCss from './notebook.css?raw'
import type { Doc, Feed } from './model'
export const run = <T = void>(op: string, args: object = {}) => invoke<T>('library', { op, args })
export const reason = (e: unknown) => (e instanceof Error ? e.message : String(e))
export const openArticle = (url: string) => invoke<void>('open_article', { url })
export const backup = () => invoke<boolean>('backup')
export const saveText = (name: string, ext: string, text: string) =>
  invoke<boolean>('save_text', { name, ext, text })

export function escapeHtml(s: string) {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}
export function exportSources(feeds: Feed[]) {
  const lines = feeds.map(
    (f) =>
      '<outline type="rss" text="' +
      escapeHtml(f.name) +
      '" title="' +
      escapeHtml(f.name) +
      '" xmlUrl="' +
      escapeHtml(f.url) +
      '"/>',
  )
  return saveText(
    'GlossCase 订阅',
    'opml',
    '<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0"><head><title>GlossCase</title></head><body>\n' +
      lines.join('\n') +
      '\n</body></opml>',
  )
}
export function promptFor(doc: Doc, quote: string) {
  const parts = [
    '我在读《' + doc.title + '》。',
    doc.url,
    quote ? '我选中的原文如下\n' + quote : '',
    doc.prompt || '请解释材料中最重要的论点、证据和局限，帮我找出值得继续追问的问题。',
    '请区分原文、你的解释和不确定的推断。无法查看原文时请注明。',
  ]
  return parts.filter(Boolean).join('\n\n')
}

export function renderExport(doc: Doc, ext: 'html' | 'md') {
  const e = escapeHtml
  const text = doc.body || doc.summary
  const src = canonical(doc.url)?.url
  if (ext === 'md') {
    const sections = [
      '# ' + e(doc.title),
      doc.subtitle ? e(doc.subtitle) : '',
      src || '',
      !doc.body && doc.summary ? '## 导读与摘要' : '',
      e(text),
    ]
    doc.notes.forEach((n, i) =>
      sections.push(
        '## 笔记 ' + (i + 1),
        n.quote ? '> ' + e(n.quote).split('\n').join('\n> ') : '',
        n.discussion ? '### AI 讨论\n\n' + e(n.discussion) : '',
        n.content ? '### 我的笔记\n\n' + e(n.content) : '',
      ),
    )
    return sections.filter(Boolean).join('\n\n') + '\n'
  }
  const anchors = new Set<number>()
  const blocks = articleBlocks(text)
  const body = blocks
    .map(({ type, text: t }) => {
      let pos = 0,
        str = ''
      const hits = doc.notes
        .map((n, i) => ({ n, i, at: n.quote ? t.indexOf(n.quote) : -1 }))
        .filter((h) => h.at >= 0 && text.indexOf(h.n.quote) === text.lastIndexOf(h.n.quote))
        .sort((a, b) => a.at - b.at)
      for (const { n, i, at } of hits) {
        if (at < pos) continue
        anchors.add(i)
        const excerpt = Array.from(n.content || n.discussion || '查看批注')
        const tip = e(excerpt.slice(0, 170).join('')) + (excerpt.length > 170 ? '…' : '')
        str +=
          e(t.slice(pos, at)) +
          '<a id="q' +
          i +
          '" class="quote" href="#n' +
          i +
          '">' +
          e(n.quote) +
          '<sup>' +
          (i + 1) +
          '</sup><span class="tooltip" role="tooltip"><b>笔记 ' +
          (i + 1) +
          '</b>' +
          tip +
          '</span></a>'
        pos = at + n.quote.length
      }
      str += e(t.slice(pos))
      const tag = type === 'heading' ? 'h2' : type === 'code' ? 'pre' : 'p'
      return '<' + tag + '>' + str + '</' + tag + '>'
    })
    .join('\n')
  const notes = doc.notes
    .map((n, i) =>
      [
        '<aside id="n' + i + '">',
        anchors.has(i) ? '<a class="back" href="#q' + i + '">回到原句 ↑</a>' : '',
        '<b>笔记 ' + (i + 1) + '</b>',
        n.quote ? '<blockquote>' + e(n.quote) + '</blockquote>' : '',
        n.discussion
          ? '<details' +
            (n.content ? '' : ' open') +
            '><summary>AI 讨论</summary><p>' +
            e(n.discussion) +
            '</p></details>'
          : '',
        n.content ? '<p>' + e(n.content) + '</p>' : '',
        '</aside>',
      ].join(''),
    )
    .join('\n')
  return [
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;;style-src &#39;unsafe-inline&#39;;base-uri &#39;none&#39;;form-action &#39;none&#39;">',
    '<title>' + e(doc.title) + '</title><style>' + notebookCss + '</style></head><body>',
    '<header><small><strong>GlossCase</strong><span>' +
      e(doc.site) +
      (doc.folder ? '　/　' + e(doc.folder) : '') +
      '</span></small>',
    '<h1>' + e(doc.title) + '</h1>',
    doc.subtitle ? '<em>' + e(doc.subtitle) + '</em>' : '',
    '<div class="details">' +
      (src ? '<a href="' + e(src) + '" rel="noreferrer">打开原文 ↗</a>　' : '') +
      (notes ? '<a href="#notes">' + doc.notes.length + ' 条共读笔记 ↓</a>' : '') +
      '</div></header>',
    !doc.body && doc.summary ? '<h2>导读与摘要</h2>' : '',
    '<article>' + body + '</article>',
    notes ? '<section id="notes"><h2>共读笔记</h2>' + notes + '</section>' : '',
    '</body></html>',
  ].join('\n')
}
