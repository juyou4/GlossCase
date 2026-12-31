import { useEffect, useMemo, useState, useRef } from 'react'
import { BookMarked, FileText, FileUp, MessagesSquare, FolderPlus, Link2 } from 'lucide-react'
import Papa from 'papaparse'
import { Brand, FieldCheck, Modal, fileText, modKey } from './Common'
import { candidates, captureLinks, fromHtml, fromSavory, scan, type Candidate } from './parsing'
import { reason, run } from './bridge'
import { MotionIcon, Tabs } from './motion/Motion'
import type { Entry, AddResult, Destination, CaptureMode } from './model'

export type Initial = { folder?: string; text: string; anchors: Entry[]; file?: File; mode?: CaptureMode }
type Props = {
  initial: Initial
  folders: string[]
  current: string
  close: () => void
  done: (result: AddResult, fetchIds: number[], target: Destination) => void
}
export function Capture({ initial, folders, current, close, done }: Props) {
  const [text, setText] = useState(initial.text)
  const [anchors, setAnchors] = useState(initial.anchors)
  const [imports, setImports] = useState<Candidate[] | null>(null)
  const [mode, setMode] = useState<CaptureMode>(initial.mode || 'links')
  const [name, setName] = useState('')
  const [source, setSource] = useState('')
  const [excludes, setExcludes] = useState<Set<string>>(new Set())
  const [titles, setTitles] = useState<Record<string, string>>({})
  const [folder, setFolder] = useState(current)
  const [custom, setCustom] = useState(false)
  const [includeGitHub, setIncludeGitHub] = useState(false)
  const [auto, setAuto] = useState(true)
  const [saving, setSaving] = useState<Destination | null>(null)
  const locked = useRef(false)
  const [error, setError] = useState('')
  const [cap, setCap] = useState(60)
  const pick = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (initial.file) void read(initial.file)
  }, [initial.file])
  const links = mode === 'links'
  const chat = mode === 'chat'
  const candidatesForImport = useMemo(
    () => (links ? (imports ?? scan(text, anchors)) : []),
    [links, imports, text, anchors],
  )
  const { reading, skipped } = useMemo(() => captureLinks(candidatesForImport), [candidatesForImport])
  const rows = includeGitHub ? candidatesForImport : reading
  const chosen = rows.filter((r) => !excludes.has(r.key))
  const canSave = links ? chosen.length > 0 : !!text.trim()
  const allSelected = chosen.length === rows.length
  const placeholder =
    text
      .trim()
      .split('\n')[0]
      .replace(/^#+\s*/, '')
      .slice(0, 70) || (chat ? '一段新的对话' : '一篇新的文章')
  const reset = () => {
    setError('')
    setIncludeGitHub(false)
    setExcludes(new Set())
    setTitles({})
    setCap(60)
  }
  async function read(file: File) {
    try {
      reset()
      const data = await fileText(file)
      let list: Candidate[] | null = null
      if (/\.csv$/i.test(file.name)) {
        const rows = Papa.parse<Record<string, string>>(data, {
          header: true,
          skipEmptyLines: true,
          transformHeader: (h) => h.toLowerCase().trim(),
        }).data
        list = candidates(
          rows.map((r) => ({
            url: r.url || r.link || r.tweeturl || r['网址'] || '',
            title: r.title || r['标题'] || r.text?.slice(0, 90) || '',
            folder: r.folder || '',
            prompt: r.excerpt || '',
            body: r.text || '',
          })),
        )
      } else if (/\.json$/i.test(file.name)) {
        list = fromSavory(data)
      } else if (/\.html?$/i.test(file.name)) {
        list = candidates(fromHtml(data))
      }
      if (list && !list.length) throw Error('文件中没有识别到支持的链接。JSON 目前支持常见 X 书签格式。')
      setImports(list)
      setText(list ? '' : data)
      setAnchors([])
      setSource(file.name)
      if (list) setMode('links')
    } catch (e) {
      setError(reason(e))
    }
  }
  function attemptClose() {
    if (!saving) close()
  }
  async function submit(target: Destination) {
    if (locked.current || !canSave) return
    if (custom && !folder.trim()) {
      setError('请填写新文件夹名称')
      return
    }
    if (links && chosen.length > 2000) {
      setError('一次最多导入 2,000 条，请缩小选择或分批导入')
      return
    }
    const entries: Entry[] = !links
      ? [{ url: '', kind: mode, body: text.trim(), title: name.trim() || placeholder, folder }]
      : chosen.map((r) => ({
          ...r,
          title: titles[r.key]?.trim() || r.title,
          autoTitle: !titles[r.key]?.trim() && r.autoTitle,
          folder: folder || r.folder || '',
        }))
    locked.current = true
    setSaving(target)
    try {
      const res = await run<AddResult>('add', {
        entries,
        target,
        source: source || (chat ? 'AI 对话' : links ? '手动添加' : '粘贴正文'),
      })
      if (!res.ids.length) throw Error('没有可保存的公开链接')
      const ids = links && auto ? res.pending.slice(0, 60) : []
      done(res, ids, target)
    } catch (e) {
      locked.current = false
      setSaving(null)
      setError(reason(e))
    }
  }
  return (
    <Modal title="添加内容" onClose={attemptClose} wide>
      <div className="capture-tools">
        <Tabs<CaptureMode>
          label="保存方式"
          value={mode}
          options={[
            [
              'links',
              <>
                <Link2 />
                提取链接
              </>,
            ],
            [
              'article',
              <>
                <FileText />
                文章正文
              </>,
            ],
            [
              'chat',
              <>
                <MessagesSquare />
                整段对话
              </>,
            ],
          ]}
          change={(m) => {
            setMode(m)
            setError('')
            setIncludeGitHub(false)
          }}
        />
        <button className="quiet" onClick={() => pick.current?.click()}>
          <FileUp />
          导入文件
        </button>
        <input
          hidden
          ref={pick}
          type="file"
          accept=".txt,.md,.csv,.json,.html,.htm"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void read(f)
            e.target.value = ''
          }}
        />
      </div>
      {!links && (
        <input
          aria-label={chat ? '对话标题' : '文章标题'}
          className="field"
          placeholder={placeholder}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      )}
      {imports && links ? (
        <div className="hint file-notice">
          {source}
          <button
            onClick={() => {
              setImports(null)
              setSource('')
              reset()
            }}
          >
            换成粘贴
          </button>
        </div>
      ) : (
        <textarea
          aria-label="粘贴内容"
          data-autofocus
          className={'field paste ' + (!links ? 'big' : '')}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setImports(null)
            setAnchors([])
            setSource('')
            reset()
          }}
          onPaste={(e) => {
            const html = e.clipboardData.getData('text/html')
            if (!html || !links) return
            const next = fromHtml(html)
            if (!next.length) return
            e.preventDefault()
            const input = e.currentTarget
            const before = text.slice(0, input.selectionStart),
              after = text.slice(input.selectionEnd)
            setText(before + e.clipboardData.getData('text/plain') + after)
            setSource('')
            setAnchors(before || after ? [...anchors, ...next] : next)
            reset()
          }}
          placeholder={
            links
              ? '粘贴文章链接、X 帖子、论文或 AI 对话，自动提取其中的链接…'
              : chat
                ? '粘贴整段讨论，保留原文和其中的链接，不会拆成多篇。'
                : '粘贴文章正文，整篇保存在本机。'
          }
          onKeyDown={(e) => {
            if (!e.nativeEvent.isComposing && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              void submit('queue')
            }
          }}
        />
      )}
      {links && candidatesForImport.length > 0 && (
        <div className="splitline capture-summary">
          <b>
            {rows.length ? '已选 ' + chosen.length + ' / ' + rows.length + ' 条' : '已跳过 ' + skipped + ' 条'}
          </b>
          <div className="spacer" />
          {skipped > 0 && (
            <label className="github-option">
              <input
                type="checkbox"
                checked={includeGitHub}
                onChange={(e) => setIncludeGitHub(e.target.checked)}
              />
              包含 GitHub（{skipped}）
            </label>
          )}
          {!!rows.length && (
            <button
              className="quiet"
              onClick={() => setExcludes(allSelected ? new Set(rows.map((r) => r.key)) : new Set())}
            >
              {allSelected ? '取消全选' : '全选'}
            </button>
          )}
        </div>
      )}
      {links && !!rows.length && (
        <div className="previewlist">
          {rows.slice(0, cap).map((r) => (
            <div key={r.key} className="capture-row">
              <button
                aria-label={'选择 ' + r.title}
                aria-pressed={!excludes.has(r.key)}
                onClick={() => {
                  const s = new Set(excludes)
                  if (s.has(r.key)) s.delete(r.key)
                  else s.add(r.key)
                  setExcludes(s)
                }}
              >
                <FieldCheck checked={!excludes.has(r.key)} />
              </button>
              <Brand url={r.url} />
              <div>
                <input
                  aria-label="收藏标题"
                  value={titles[r.key] ?? r.title}
                  onChange={(e) => setTitles({ ...titles, [r.key]: e.target.value })}
                />
                <small>{r.url}</small>
              </div>
            </div>
          ))}
          {rows.length > cap && (
            <button className="quiet" onClick={() => setCap(cap + 100)}>
              再显示 100 条
            </button>
          )}
        </div>
      )}
      {links && skipped > 0 && !rows.length && (
        <p className="hint skip-hint">只找到 GitHub 仓库或文件链接，已默认跳过。勾选上方选项可逐条选择。</p>
      )}
      {links && !!text.trim() && !candidatesForImport.length && (
        <p className="hint">
          没有找到公开链接。可保存为
          <button onClick={() => setMode('article')}>文章正文</button> 或
          <button onClick={() => setMode('chat')}>整段对话</button>。
        </p>
      )}
      {links && !!rows.length && (
        <label className="checkbox">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
          确认后联网补全缺失的标题，不发送对话全文
          {chosen.filter((r) => r.autoTitle).length > 60 ? '（前 60 条）' : ''}
        </label>
      )}
      {links && !text && !candidatesForImport.length && (
        <p className="hint">支持 Markdown、网页富文本、CSV 和 X 书签 JSON。订阅文件请在「管理订阅」导入。</p>
      )}
      <div className="folder-picker">
        <span>文件夹</span>
        {custom ? (
          <input
            className="field"
            placeholder="新文件夹名称"
            aria-label="新文件夹名称"
            maxLength={60}
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
          />
        ) : (
          <select
            aria-label="归入文件夹"
            className="field"
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
          >
            <option value="">{links && imports ? '沿用文件分类' : '不分类'}</option>
            {folders.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        )}
        <button
          title={custom ? '选择已有文件夹' : '新建文件夹'}
          aria-label={custom ? '选择已有文件夹' : '新建文件夹'}
          className="icon"
          onClick={() => {
            setFolder('')
            setCustom(!custom)
          }}
        >
          {custom ? '返回' : <FolderPlus />}
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="footer capture-footer">
        <button
          className="quiet push-left"
          onClick={() => void submit('library')}
          disabled={!!saving || !canSave}
          title="保存到全部内容，不加入待读清单"
        >
          <BookMarked size={16} />
          {saving === 'library' ? '保存中…' : '仅存文库'}
        </button>
        <button className="muted-btn" disabled={!!saving} onClick={attemptClose}>
          取消
        </button>
        <button
          className="primary"
          title={'加入待读清单 · ' + modKey + ' Enter'}
          onClick={() => void submit('queue')}
          disabled={!!saving || !canSave}
        >
          <MotionIcon type="inbox" size={20} />
          {saving === 'queue'
            ? '添加中…'
            : '加入待读' + (links && chosen.length ? ' ' + chosen.length + ' 条' : '')}
        </button>
      </div>
    </Modal>
  )
}
