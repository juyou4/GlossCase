import {
  useEffect,
  useLayoutEffect,
  useState,
  useRef,
  useCallback,
  type ReactNode,
  type CSSProperties,
} from 'react'
import {
  ArrowUpRight,
  Check,
  Clipboard,
  Ellipsis,
  FolderInput,
  Maximize2,
  Minimize2,
  Minus,
  PenLine,
  Plus,
  Quote,
  RotateCcw,
  Sparkles,
  ImageOff,
  X,
} from 'lucide-react'
import { coverPath } from './covers'
import { guide } from './data/starter'
import { articleBlocks } from './blocks'
import { trackReaderLayout } from './readingPosition'
import { Brand, Empty, Modal, Pop } from './Common'
import { MotionIcon, RollingNumber, Tabs } from './motion/Motion'
import { CopyAction } from './motion/Controls'
import { ReadingScrubber } from './motion/ReadingScrubber'
import { openArticle, promptFor, run, reason, renderExport, saveText } from './bridge'
import type { Doc, Note, Flash } from './model'
import { kinds, prettyDate } from './model'

type Props = {
  doc: Doc
  folders: string[]
  flash: Flash
  patch: (v: object) => Promise<void>
  reload: () => Promise<void>
  initialNotes: boolean
  focus: boolean
  behindShelf: boolean
  inQueueView: boolean
  toggleFocus: () => void
}
type Sheet = 'note' | 'rename' | 'body' | 'move' | 'deleteNote' | null
const emptyNote: Note = { quote: '', content: '', discussion: '' }
async function copy(text: string, flash: Flash) {
  try {
    await navigator.clipboard.writeText(text)
    flash('已复制到剪贴板')
  } catch {
    flash('复制失败，请选中文字手动复制')
  }
}
function noteLines(
  text: string,
  full: string,
  notes: Note[],
  select: (n: Note) => void,
  onTip: (el: HTMLElement, n: Note | null) => void,
) {
  const matches = notes
    .map((n) => ({ n, at: n.quote ? text.indexOf(n.quote) : -1 }))
    .filter((v) => v.at >= 0 && full.indexOf(v.n.quote) === full.lastIndexOf(v.n.quote))
    .sort((a, b) => a.at - b.at)
  const pieces: ReactNode[] = []
  let current = 0
  for (const { at, n } of matches) {
    if (at < current) continue
    pieces.push(text.slice(current, at))
    pieces.push(
      <mark
        tabIndex={0}
        key={n.id}
        onMouseEnter={(e) => onTip(e.currentTarget, n)}
        onMouseLeave={(e) => onTip(e.currentTarget, null)}
        onFocus={(e) => onTip(e.currentTarget, n)}
        onBlur={(e) => onTip(e.currentTarget, null)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') select(n)
        }}
        onClick={() => select(n)}
      >
        {n.quote}
      </mark>,
    )
    current = at + n.quote.length
  }
  pieces.push(text.slice(current))
  return pieces
}

export function Reader({
  doc,
  folders,
  flash,
  patch,
  reload,
  initialNotes,
  focus,
  toggleFocus,
  behindShelf,
  inQueueView,
}: Props) {
  const [tab, tabSet] = useState<'read' | 'notes'>(initialNotes ? 'notes' : 'read')
  const [sheet, setSheet] = useState<Sheet>(null)
  const [note, setNote] = useState<Note>(emptyNote)
  const [confirmDiscard, askDiscard] = useState(false)
  const initialNote = useRef<Note>(emptyNote)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [font, setFont] = useState(() => Number(localStorage.getItem('gc-size')) || 17)
  const [serif, setSerif] = useState(() => localStorage.getItem('gc-serif') === 'on')
  type Artwork = 'score' | 'lake' | 'none'
  const [artwork, setArtwork] = useState<Artwork>(() => {
    const saved = localStorage.getItem('gc-artwork')
    return saved === 'none' || saved === 'lake' ? saved : 'score'
  })
  const meter = useRef<HTMLSpanElement>(null)
  const [quote, setQuote] = useState<{ x: number; y: number; text: string } | null>(null)
  const [tip, setTip] = useState<{ x: number; y: number; note: Note } | null>(null)
  const scroll = useRef<HTMLDivElement>(null),
    article = useRef<HTMLElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const marked = doc.stage === 'done'
  const isSaved = doc.saved !== null
  const origins = [...new Set(doc.origins.map((x) => (x === '快速收藏' ? '手动添加' : x)))]
  const original = origins.find((x) => /^https?:\/\//.test(x))
  const intro = guide(doc.url)
  const directXArticle = /^https:\/\/x\.com\/[^/]+\/articles?\//.test(doc.url)
  const body = doc.body || [doc.summary, intro].filter(Boolean).join('\n\n')
  const src = doc.site || kinds[doc.kind]
  const persisted = useRef(doc.progress)
  const pendingScroll = useRef<{ id: number; progress: number } | null>(null)
  const commitScroll = useCallback(() => {
    const next = pendingScroll.current
    if (!next) return
    pendingScroll.current = null
    persisted.current = next.progress
    void run('change', next).catch((e) => flash(reason(e)))
  }, [flash])
  const clearOverlays = useCallback(() => {
    setQuote(null)
    setTip(null)
  }, [])
  useEffect(() => {
    const hide = () => {
      if (!window.getSelection()?.toString().trim()) setQuote(null)
    }
    document.addEventListener('selectionchange', hide)
    window.addEventListener('resize', clearOverlays)
    window.addEventListener('pagehide', commitScroll)
    return () => {
      document.removeEventListener('selectionchange', hide)
      window.removeEventListener('resize', clearOverlays)
      window.removeEventListener('pagehide', commitScroll)
      clearTimeout(timer.current)
      commitScroll()
    }
  }, [clearOverlays, commitScroll])
  useLayoutEffect(() => {
    const el = scroll.current
    if (el)
      el.scrollTop =
        tab === 'read' && persisted.current < 99
          ? ((el.scrollHeight - el.clientHeight) * persisted.current) / 100
          : 0
  }, [tab, !!doc.body])
  const paintMeter = useCallback(() => {
    const el = scroll.current
    if (!el || !meter.current) return
    const range = el.scrollHeight - el.clientHeight
    meter.current.style.transform =
      'scaleX(' + (range > 0 ? Math.min(1, Math.max(0, el.scrollTop / range)) : 0) + ')'
  }, [])
  useLayoutEffect(() => {
    const el = scroll.current
    if (!el) return
    return trackReaderLayout(el, article.current, paintMeter, clearOverlays)
  }, [tab, !!doc.body, paintMeter, clearOverlays])
  function scrollChanged() {
    paintMeter()
    clearOverlays()
    if (!scroll.current || tab !== 'read' || !isSaved || marked || !doc.body) return
    const el = scroll.current,
      h = el.scrollHeight - el.clientHeight
    const progress = Math.min(99, Math.max(0, Math.round((el.scrollTop / h) * 100)))
    clearTimeout(timer.current)
    if (h <= 0 || progress === persisted.current) {
      pendingScroll.current = null
      return
    }
    pendingScroll.current = { id: doc.id, progress }
    timer.current = setTimeout(commitScroll, 440)
  }
  function selection() {
    const sel = window.getSelection()
    if (
      !sel ||
      !sel.rangeCount ||
      !sel.toString().trim() ||
      !article.current?.contains(sel.anchorNode) ||
      !article.current?.contains(sel.focusNode)
    ) {
      setQuote(null)
      return
    }
    const rect = sel.getRangeAt(0).getBoundingClientRect()
    setQuote({
      x: Math.max(10, Math.min(innerWidth - 242, rect.left + rect.width / 2 - 115)),
      y: rect.top < 65 ? rect.bottom + 6 : rect.top - 50,
      text: sel.toString().trim(),
    })
  }
  function onTip(el: HTMLElement, n: Note | null) {
    if (!n) {
      setTip(null)
      return
    }
    const b = el.getBoundingClientRect()
    setTip({
      x: Math.min(window.innerWidth - 333, Math.max(14, b.left - 20)),
      y: b.bottom < window.innerHeight - 193 ? b.bottom + 9 : Math.max(15, b.top - 173),
      note: n,
    })
  }
  function edit(n: Note = emptyNote) {
    initialNote.current = { ...n }
    askDiscard(false)
    clearOverlays()
    setNote({ ...n })
    setSheet('note')
    setError('')
  }
  function dialog(s: Sheet, value: string) {
    askDiscard(false)
    setSheet(s)
    setInput(value)
    setError('')
  }
  function cancel() {
    if (saving) return
    const dirty =
      sheet === 'note'
        ? note.quote !== initialNote.current.quote ||
          note.content !== initialNote.current.content ||
          note.discussion !== initialNote.current.discussion
        : sheet === 'body' && input !== doc.body
    if (dirty) {
      askDiscard(true)
      return
    }
    setSheet(null)
  }
  async function save() {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      if (sheet === 'note' || sheet === 'deleteNote') {
        await run('note', {
          id: doc.id,
          noteId: note.id,
          quote: note.quote,
          content: note.content,
          discussion: note.discussion,
          delete: sheet === 'deleteNote',
        })
        await reload()
        flash(sheet === 'note' ? '笔记已保存' : '已删除这条笔记')
      } else if (sheet === 'rename') {
        await patch({ title: input.trim() })
      } else if (sheet === 'body') {
        pendingScroll.current = null
        persisted.current = 0
        await patch({ body: input.trim(), progress: 0 })
      } else if (sheet === 'move') {
        await patch({ folder: input, save: true })
        flash('已更新文件夹')
      }
      setSheet(null)
    } catch (e) {
      setError(reason(e))
    } finally {
      setSaving(false)
    }
  }
  async function loadText() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await run('fetch', { id: doc.id })
      await reload()
      flash('正文已保存，可离线阅读')
    } catch (e) {
      setError(reason(e))
    } finally {
      setBusy(false)
    }
  }
  async function download(ext: 'html' | 'md') {
    try {
      const exportedDoc = doc.body ? doc : { ...doc, summary: body }
      if (await saveText(doc.title, ext, renderExport(exportedDoc, ext)))
        flash('已导出 ' + ext.toUpperCase() + ' 文件')
    } catch (e) {
      flash(reason(e))
    }
  }
  const open = (url = doc.url) => void openArticle(url).catch((e) => flash(reason(e)))
  const update = (changes: object) => void patch(changes).catch((e) => flash(reason(e)))
  const queueAction = doc.queued ? '移出待读' : marked ? '放回待读' : '加入待读'
  const queueControl =
    isSaved &&
    !doc.hidden &&
    !inQueueView &&
    (doc.queued ? (
      <span className="queue-state">
        <MotionIcon type="inbox" size={16} />
        已在待读
      </span>
    ) : (
      <button className="queue-state" onClick={() => update({ queued: true })}>
        <MotionIcon type="inbox" size={16} />
        {queueAction}
      </button>
    ))
  const ask = (text = '') => void copy(promptFor(doc, text), flash)
  const changeTab = (t: 'read' | 'notes') => {
    clearOverlays()
    tabSet(t)
    setError('')
  }
  function deviceFont(v: number) {
    localStorage.setItem('gc-size', String(v))
    setFont(v)
  }
  const editTitle =
    sheet === 'note'
      ? note.id
        ? '编辑笔记'
        : '新建共读笔记'
      : sheet === 'deleteNote'
        ? '删除笔记'
        : sheet === 'rename'
          ? '修改标题'
          : sheet === 'move'
            ? '移动到文件夹'
            : doc.body
              ? '编辑本地正文'
              : '粘贴正文'
  const createNote = (
    <button className="primary small" onClick={() => edit()}>
      <Plus />
      新建笔记
    </button>
  )
  return (
    <section className="reader" aria-label="阅读区" aria-hidden={behindShelf} inert={behindShelf}>
      <header className="reader-top">
        <Tabs<'read' | 'notes'>
          skin="reader-tabs"
          label="阅读与笔记"
          value={tab}
          change={changeTab}
          options={[
            [
              'read',
              <>
                <MotionIcon type="read" size={21} />
                阅读
              </>,
            ],
            [
              'notes',
              <>
                <MotionIcon type="notes" size={21} />
                笔记{doc.notes.length ? ' ' + doc.notes.length : ''}
              </>,
            ],
          ]}
        />
        <div className="spacer" />
        {!doc.hidden && isSaved && (
          <>
            <button
              className={'icon ' + (doc.star ? 'starred' : '')}
              data-tip={doc.star ? '取消星标' : '加星标'}
              aria-label={doc.star ? '取消星标' : '加星标'}
              onClick={() => update({ star: !doc.star })}
            >
              <MotionIcon type="star" play={doc.star} size={23} />
            </button>
            <button
              className={'icon ' + (marked ? 'green' : '')}
              data-tip={marked ? '放回待读' : '标为已读'}
              aria-label={marked ? '放回待读' : '标为已读'}
              onClick={() => update({ stage: marked ? 'later' : 'done', progress: marked ? 0 : 100 })}
            >
              <MotionIcon type="done" size={22} />
            </button>
          </>
        )}
        {doc.hidden ? (
          <button className="quiet" onClick={() => update({ hidden: false })}>
            <RotateCcw />
            恢复
          </button>
        ) : (
          !isSaved && (
            <button className="primary small" onClick={() => update({ queued: true })}>
              <MotionIcon type="bookmark" />
              加入待读
            </button>
          )
        )}
        <Pop label="阅读设置" trigger={<span className="type-icon">Aa</span>}>
          {() => (
            <div className="appearance">
              <div className="splitline">
                <b>正文字号</b>
                <div className="size-pick">
                  <button
                    className="icon"
                    aria-label="缩小字号"
                    disabled={font <= 14}
                    onClick={() => deviceFont(font - 1)}
                  >
                    <Minus />
                  </button>
                  <RollingNumber value={font} />
                  <button
                    className="icon"
                    aria-label="放大字号"
                    disabled={font >= 24}
                    onClick={() => deviceFont(font + 1)}
                  >
                    <Plus />
                  </button>
                </div>
              </div>
              <Tabs<'sans' | 'serif'>
                label="正文字体"
                value={serif ? 'serif' : 'sans'}
                change={(v) => {
                  localStorage.setItem('gc-serif', v === 'serif' ? 'on' : 'off')
                  setSerif(v === 'serif')
                }}
                options={[
                  ['sans', '无衬线'],
                  ['serif', <span className="serif-label">衬线字体</span>],
                ]}
              />
              <div className="splitline">
                <b>文章封面</b>
              </div>
              <div className="artwork-pick" role="group" aria-label="文章封面">
                {(
                  [
                    ['score', '波纹'],
                    ['lake', '山林'],
                    ['none', '无封面'],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    aria-pressed={artwork === k}
                    onClick={() => {
                      localStorage.setItem('gc-artwork', k)
                      setArtwork(k)
                    }}
                  >
                    <span>
                      {k === 'none' ? (
                        <ImageOff size={16} />
                      ) : (
                        <img draggable={false} src={'./covers/' + k + '-0.webp'} alt="" />
                      )}
                    </span>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </Pop>
        <button
          className="icon focus-control"
          data-tip={focus ? '退出专注阅读 · Esc' : '专注阅读'}
          aria-label={focus ? '退出专注阅读' : '专注阅读'}
          onClick={toggleFocus}
        >
          {focus ? <Minimize2 /> : <Maximize2 />}
        </button>
        <span className="line" />
        <Pop label="更多操作" trigger={<Ellipsis />}>
          {(close) => (
            <>
              {isSaved && !doc.hidden && (
                <button
                  className="menuitem"
                  onClick={() => {
                    close()
                    update({ queued: !doc.queued })
                  }}
                >
                  <MotionIcon type="inbox" size={19} />
                  {queueAction}
                </button>
              )}
              {doc.url && (
                <button
                  className="menuitem"
                  onClick={() => {
                    close()
                    void copy(doc.url, flash)
                  }}
                >
                  <MotionIcon type="copy" size={19} />
                  复制链接
                </button>
              )}
              <button
                className="menuitem"
                onClick={() => {
                  close()
                  dialog('rename', doc.title)
                }}
              >
                <PenLine />
                修改标题
              </button>
              <button
                className="menuitem"
                onClick={() => {
                  close()
                  dialog('move', doc.folder)
                }}
              >
                <FolderInput />
                移动到文件夹
              </button>
              <button
                className="menuitem"
                onClick={() => {
                  close()
                  dialog('body', doc.body)
                }}
              >
                <Clipboard />
                {doc.body ? '编辑本地正文' : '粘贴正文'}
              </button>
              <hr />
              <button
                className="menuitem"
                onClick={() => {
                  close()
                  void download('html')
                }}
              >
                <MotionIcon type="download" size={19} />
                导出离线 HTML
              </button>
              <button
                className="menuitem"
                onClick={() => {
                  close()
                  void download('md')
                }}
              >
                <MotionIcon type="download" size={19} />
                导出 Markdown
              </button>
              {!doc.hidden && (
                <>
                  <hr />
                  <button
                    className="menuitem danger"
                    onClick={() => {
                      close()
                      update({ hidden: true })
                    }}
                  >
                    <MotionIcon type="trash" size={21} />
                    {isSaved ? '移到回收站' : '忽略这篇更新'}
                  </button>
                </>
              )}
            </>
          )}
        </Pop>
        <span className="read-meter" ref={meter} aria-hidden="true" />
      </header>
      <div className="reader-scroll" ref={scroll} onScroll={scrollChanged}>
        <div className={'reading-page' + (tab === 'notes' ? ' notes-page' : '')}>
          {tab === 'read' ? (
            <>
              <div className="meta">
                <Brand url={doc.url} kind={doc.kind} size={19} />
                <strong title={src}>{src}</strong>
                {doc.url && (
                  <>
                    <i />
                    <span>{kinds[doc.kind]}</span>
                  </>
                )}
                {doc.folder && (
                  <>
                    <i />
                    <span className="meta-folder" title={doc.folder}>
                      {doc.folder}
                    </span>
                  </>
                )}
                {queueControl}
                {doc.url && (
                  <button className="go-link" onClick={() => open()}>
                    打开原文 <ArrowUpRight size={14} />
                  </button>
                )}
              </div>
              <h1>{doc.title}</h1>
              {doc.subtitle && <div className="subtitle">{doc.subtitle}</div>}
              {doc.kind !== 'chat' && artwork !== 'none' && (
                <div className="cover" data-artwork={artwork} key={artwork}>
                  <img src={coverPath(doc, artwork)} draggable={false} className="landscape" alt="" />
                </div>
              )}
              <div className="article-tools">
                {doc.body ? (
                  <span className="cached">
                    <Check size={15} />
                    已存本地 · {doc.body.length.toLocaleString()} 字符
                  </span>
                ) : (
                  <span className="cached">
                    <MotionIcon type="read" size={18} />
                    {doc.summary ? (doc.origins.includes('起步选读') ? '阅读导引' : '内容摘要') : '链接收藏'}
                  </span>
                )}
                {!doc.body && doc.url && !directXArticle && (
                  <button className="quiet" onClick={() => void loadText()} disabled={busy}>
                    {busy ? (
                      <>
                        <MotionIcon type="refresh" play />
                        <span className="shimmer-text">正在提取…</span>
                      </>
                    ) : (
                      <>
                        <MotionIcon type="read" size={18} />
                        提取正文
                      </>
                    )}
                  </button>
                )}
                <button className="quiet take-note" onClick={() => edit()}>
                  <MotionIcon type="notes" size={18} />
                  写笔记
                </button>
              </div>
              {!sheet && error && (
                <div className="notice">
                  <span>{error}</span>
                  <button onClick={() => dialog('body', doc.body)}>粘贴正文</button>
                </div>
              )}
              <article
                style={{ '--type-size': font + 'px' } as CSSProperties}
                className={serif ? 'prose serif' : 'prose'}
                ref={article}
                onMouseUp={selection}
                onKeyUp={selection}
              >
                {articleBlocks(body).map(({ text, type }, i) => {
                  const children = noteLines(text, body, doc.notes, edit, onTip)
                  if (type === 'code') return <pre key={i}>{children}</pre>
                  if (type === 'heading') return <h2 key={i}>{children}</h2>
                  return <p key={i}>{children}</p>
                })}
              </article>
              {!body && (
                <div className="placeholder">
                  <MotionIcon type="read" size={32} />
                  <h3>链接已保存</h3>
                  <p>
                    {directXArticle
                      ? '请在 X 打开文章后点纸袋保存正文，也可以手动粘贴。'
                      : '可以提取网页正文，也可以直接打开原文，选好内容再粘贴回来。'}
                  </p>
                  <button className="muted-btn" onClick={() => dialog('body', '')}>
                    粘贴正文
                  </button>
                </div>
              )}
              <div className="question">
                <span className="question-symbol">
                  <Sparkles size={16} />
                </span>
                <div>
                  <b>与 AI 共读</b>
                  <p>
                    {doc.prompt || '选中原文片段，复制共读问题到你常用的 AI，再把讨论和自己的结论保存到这里。'}
                  </p>
                  <div className="actions">
                    <CopyAction label="复制共读问题" doneLabel="已复制问题" onCopy={() => ask()} />
                    <button className="quiet" onClick={() => edit()}>
                      <Plus size={15} />
                      记录讨论
                    </button>
                  </div>
                </div>
              </div>
              {doc.origins.length > 0 && (
                <div className="origins">
                  <span>来源</span>
                  {origins.filter((x) => x !== original).join(' · ')}
                  {original && (
                    <button onClick={() => open(original)}>
                      查看来源页 <ArrowUpRight size={14} />
                    </button>
                  )}
                </div>
              )}
              {isSaved && !doc.hidden && (
                <button
                  className="muted-btn read-end"
                  onClick={() => update({ stage: marked ? 'later' : 'done', progress: marked ? 0 : 100 })}
                >
                  <MotionIcon type="done" size={22} />
                  {marked ? '放回待读' : '标为已读'}
                </button>
              )}
            </>
          ) : (
            <>
              <div className="meta">
                <Brand url={doc.url} kind={doc.kind} size={19} />
                <strong title={src}>{src}</strong>
                <i />
                <span>共读笔记</span>
                {queueControl}
              </div>
              <h1 className="note-title">{doc.title}</h1>
              {doc.notes.length > 0 ? (
                <div className="splitline note-actions">
                  <span className="hint">{doc.notes.length} 条笔记</span>
                  {createNote}
                </div>
              ) : (
                <Empty
                  title="还没有笔记"
                  icon={<MotionIcon type="notes" size={34} />}
                  action={
                    <div className="actions">
                      <button className="muted-btn small" onClick={() => changeTab('read')}>
                        <MotionIcon type="read" size={19} />
                        回到阅读
                      </button>
                      {createNote}
                    </div>
                  }
                >
                  可以直接记下想法，也可以回到原文选句批注。
                </Empty>
              )}
              {doc.notes.map((n) => (
                <section className="note-card" key={n.id}>
                  <div className="splitline">
                    <small>{prettyDate(n.updated!)}</small>
                    <div className="actions">
                      <button className="icon" title="编辑笔记" aria-label="编辑笔记" onClick={() => edit(n)}>
                        <PenLine />
                      </button>
                      <button
                        className="icon"
                        title="删除笔记"
                        aria-label="删除笔记"
                        onClick={() => {
                          setNote(n)
                          dialog('deleteNote', '')
                        }}
                      >
                        <MotionIcon type="trash" size={21} />
                      </button>
                    </div>
                  </div>
                  {n.quote && (
                    <button
                      className="blockquote"
                      title="在阅读区定位"
                      onClick={() => {
                        changeTab('read')
                        requestAnimationFrame(() => {
                          const target = [...(article.current?.querySelectorAll('mark') || [])].find(
                            (m) => m.textContent === n.quote,
                          )
                          if (!target) {
                            flash('保留了原句，当前正文中未找到唯一位置')
                            return
                          }
                          target.scrollIntoView({ block: 'center' })
                          target.focus({ preventScroll: true })
                        })
                      }}
                    >
                      {n.quote}
                    </button>
                  )}
                  {n.content && <p>{n.content}</p>}
                  {n.discussion && (
                    <details open={!n.content}>
                      <summary>AI 讨论</summary>
                      <p>{n.discussion}</p>
                    </details>
                  )}
                </section>
              ))}
            </>
          )}
        </div>
      </div>
      {tab === 'read' && (
        <ReadingScrubber
          scrollRef={scroll}
          articleRef={article}
          dep={doc.id + ':' + doc.notes.length + ':' + doc.body.length + ':' + body.length}
        />
      )}
      {quote && (
        <div
          className="selection"
          style={{ left: quote.x, top: quote.y }}
          onMouseDown={(e) => e.preventDefault()}
        >
          <button onClick={() => edit({ ...emptyNote, quote: quote.text })}>
            <Quote size={14} />
            写批注
          </button>
          <span />
          <button
            onClick={() => {
              ask(quote.text)
              setQuote(null)
            }}
          >
            <Sparkles size={14} />
            复制共读问题
          </button>
          <button aria-label="关闭选区菜单" onClick={() => setQuote(null)}>
            <X size={13} />
          </button>
        </div>
      )}
      {tip && !quote && (
        <div role="tooltip" className="floating-note" style={{ left: tip.x, top: tip.y }}>
          <b>共读笔记</b>
          <p>{tip.note.content || tip.note.discussion || '原文摘录'}</p>
        </div>
      )}
      {sheet && (
        <Modal
          title={editTitle}
          onClose={cancel}
          onSubmit={
            sheet === 'note' && !!(note.quote + note.discussion + note.content).trim()
              ? () => void save()
              : undefined
          }
          wide={sheet === 'note' || sheet === 'body'}
        >
          {sheet === 'note' ? (
            <>
              <label className="stack">
                原文摘录
                <textarea
                  className="field"
                  aria-label="原文摘录"
                  value={note.quote}
                  placeholder="可以直接粘贴需要批注的原句"
                  onChange={(e) => setNote({ ...note, quote: e.target.value })}
                />
              </label>
              <div className="stack">
                <div className="splitline">
                  <b>AI 讨论</b>
                  <CopyAction label="复制共读问题" doneLabel="已复制问题" onCopy={() => ask(note.quote)} />
                </div>
                <textarea
                  className="field discussion"
                  aria-label="AI 讨论"
                  placeholder="将 Codex 或其他 AI 的回答粘贴到这里，仅存本机"
                  value={note.discussion}
                  onChange={(e) => setNote({ ...note, discussion: e.target.value })}
                />
              </div>
              <label className="stack">
                我的笔记
                <textarea
                  data-autofocus
                  aria-label="我的笔记"
                  className="field opinion"
                  placeholder="我的理解、结论或下一次要追问的内容…"
                  value={note.content}
                  onChange={(e) => setNote({ ...note, content: e.target.value })}
                />
              </label>
            </>
          ) : sheet === 'deleteNote' ? (
            <p className="hint">这条笔记和其中的讨论会被永久删除。文章将保留。</p>
          ) : sheet === 'body' ? (
            <>
              <p className="hint">保存正文后可以离线阅读。变更正文可能影响已有摘录的定位，批注仍会保留。</p>
              <textarea
                data-autofocus
                aria-label="正文"
                className="field big"
                value={input}
                onChange={(e) => setInput(e.target.value)}
              />
            </>
          ) : sheet === 'rename' ? (
            <input
              data-autofocus
              aria-label="标题"
              className="field"
              value={input}
              maxLength={450}
              onChange={(e) => setInput(e.target.value)}
            />
          ) : (
            <select
              data-autofocus
              className="field"
              aria-label="选择文件夹"
              value={input}
              onChange={(e) => setInput(e.target.value)}
            >
              <option value="">不分类</option>
              {folders.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          )}
          {error && <p className="error">{error}</p>}
          {confirmDiscard && (
            <div className="discard-row" role="alert">
              <span>更改还没有保存</span>
              <button className="quiet" onClick={() => askDiscard(false)}>
                继续编辑
              </button>
              <button
                className="quiet danger"
                onClick={() => {
                  setSheet(null)
                  askDiscard(false)
                }}
              >
                放弃更改
              </button>
            </div>
          )}
          <div className="footer">
            <button className="muted-btn" onClick={cancel}>
              取消
            </button>
            <button
              className={'primary ' + (sheet === 'deleteNote' ? 'warn' : '')}
              disabled={
                saving ||
                (sheet === 'note' && !(note.quote + note.discussion + note.content).trim()) ||
                (['body', 'rename'].includes(sheet) && !input.trim())
              }
              onClick={() => void save()}
            >
              {sheet === 'deleteNote' ? '删除笔记' : sheet === 'note' ? '保存笔记' : '保存'}
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
