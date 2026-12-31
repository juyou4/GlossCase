import {
  useEffect,
  useRef,
  useState,
  useCallback,
  useLayoutEffect,
  type DragEvent,
  type ReactNode,
} from 'react'
import { createRoot } from 'react-dom/client'
import { isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import {
  Archive,
  ArrowDownWideNarrow,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Database,
  Ellipsis,
  HardDrive,
  List,
  Rows3,
  PenLine,
  Plus,
  Puzzle,
  RefreshCw,
  Rss,
  Search,
  SlidersHorizontal,
  Star,
} from 'lucide-react'
import { Brand, Empty, FolderMark, folderPalette, Modal, Pop } from './Common'
import { Topbar, FrameButtons } from './Topbar'
import { DynamicToast, FloatingHelp, useRailMotion } from './motion/Surfaces'
import { Reader } from './Reader'
import { ListDivider } from './ListDivider'
import { version } from '../package.json'
import { XExtension } from './XExtension'
import { FolderShelf, type ShelfPosition } from './FolderShelf'
import { fold } from './motion/folderMotion'
import { dropSelector, useFolderDrop } from './motion/FolderDrop'
import { Sources } from './Subscriptions'
import { Capture, type Initial } from './Capture'
import { MotionIcon, Tabs, useReorder, RollingNumber } from './motion/Motion'
import { backup, run, reason } from './bridge'
import { fromHtml } from './parsing'
import {
  DEFAULT,
  labels,
  kinds,
  prettyDate,
  type Boot,
  type Kind,
  type Doc,
  type View,
  type Query,
  type Listing,
  type Row,
  type AddResult,
  type Destination,
} from './model'
import { starter } from './data/starter'
import './style.css'

type UndoMove = { id: number; from: string; to: string }
type Overlay = 'capture' | 'subscriptions' | 'folder' | 'local' | 'topic' | 'extension' | null
const blank = { text: '', anchors: [] }
const navigation = [
  ['queue', 'inbox'],
  ['star', 'star'],
  ['notes', 'notes'],
  ['done', 'done'],
  ['all', 'books'],
] as const
const sorting = [
  ['new', '最近收藏'],
  ['old', '最早收藏'],
  ['title', '按标题'],
  ['edited', '最近修改'],
] as const
const empty: Record<string, [string, string]> = {
  queue: ['待读已清空', '把值得慢慢读的文章、论文或对话收在这里。'],
  star: ['还没有星标', '点文章旁的星星，留给值得反复翻看的内容。'],
  notes: ['还没有共读笔记', '打开一篇文章，选中一段原文，记录你的理解和 AI 讨论。'],
  done: ['暂无已读文章', '阅读结束后点「标为已读」，随时回来重温。'],
  digest: ['今天暂时没有入选文章', '只看近 24 小时发现的更新。可以调整关注词，或用往期内容试排。'],
  preview: ['往期没有匹配的文章', '同步订阅后再试，或换一组关注词。试排不会把往期文章标为更新。'],
  updates: ['暂时没有新文章', '首次同步只建立记录。点左边的来源可翻阅往期内容。'],
  search: ['没有找到匹配项', '可以搜索标题、来源、文件夹、摘要或笔记内容。'],
  feed: ['还没有同步到文章', '刷新来源，或在管理订阅中检查最近一次错误。'],
  trash: ['回收站为空', '移除的收藏会保留在这里，随时可以恢复。'],
}
const noBoot: Boot = { counts: {}, folders: [], feeds: [], seeded: false, topic: '', trash: 0 }
const noList: Listing = { items: [], total: 0 }
type LoadOptions = { prefer?: number; reset?: boolean; animate?: boolean; external?: boolean }
function App() {
  const [boot, setBoot] = useState<Boot>(noBoot)
  const [ready, setReady] = useState(false)
  const [fail, setFail] = useState('')
  const [warning, setWarning] = useState('')
  const [query, setQuery] = useState<Query>(DEFAULT)
  const [listing, setListing] = useState<Listing>(noList)
  const [doc, setDoc] = useState<Doc | null>(null)
  const [chosen, setChosen] = useState(0)
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [incoming, setIncoming] = useState<Initial>(blank)
  const [folder, setFolder] = useState('')
  const [value, setValue] = useState('')
  const [removeGroup, setRemoveGroup] = useState(false)
  const [tone, setTone] = useState(0)
  const unchangedFolder = folder === value.trim() && tone === boot.folders.find((f) => f.name === folder)?.tone
  const [focus, setFocus] = useState(false)
  const [shelf, setShelf] = useState<'browse' | 'drop' | null>(null)
  const browsing = shelf === 'browse'
  const shelfPosition = useRef<ShelfPosition>({ top: 0, active: '', filter: '' })
  const [shelfRevision, setShelfRevision] = useState(0)
  const [compact, setCompact] = useState(() => localStorage.getItem('gc-compact') === 'on')
  const [railTransition, setRailTransition] = useState(false)
  const [slim, setSlim] = useState(() => matchMedia('(max-width:1030px)').matches)
  const [drawer, setDrawer] = useState(false)
  const mini = slim ? !drawer : compact
  const markers = useRailMotion(
    [
      ready,
      query.view,
      query.folder,
      query.feed,
      boot.folders.length,
      boot.feeds.length,
      focus,
      mini,
      browsing,
    ].join(':'),
  )
  useEffect(() => {
    const media = matchMedia('(max-width:1030px)')
    const sync = () => {
      setSlim(media.matches)
      setDrawer(false)
    }
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])
  useEffect(() => {
    if (!railTransition) return
    const stop = () => setRailTransition(false)
    const timer = window.setTimeout(stop, 390)
    window.addEventListener('resize', stop, { once: true })
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('resize', stop)
    }
  }, [railTransition, compact])
  function toggleRail() {
    if (slim) setDrawer((v) => !v)
    else {
      setRailTransition(true)
      setCompact(!compact)
      localStorage.setItem('gc-compact', compact ? 'off' : 'on')
    }
  }
  const [groupVisible, toggleGroups] = useState(true)
  const [sourcesVisible, toggleSources] = useState(true)
  const [notice, setNotice] = useState('')
  const [undoMove, setUndoMove] = useState<UndoMove | null>(null)
  const [dense, setDense] = useState(() => localStorage.getItem('gc-list') === 'dense')
  const [search, setSearch] = useState('')
  const [titling, setTitling] = useState(false)
  const [active, setActive] = useState<Set<number>>(new Set())
  const [dragged, drag] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    if (!dragged) return
    const clear = () => drag(null)
    window.addEventListener('dragend', clear)
    window.addEventListener('blur', clear)
    if (dragged.dataset.folder || dragged.dataset.view === 'queue') {
      dragged.classList.add('folder-over')
      fold(dragged, 'open')
    }
    return () => {
      window.removeEventListener('dragend', clear)
      window.removeEventListener('blur', clear)
      dragged.classList.remove('folder-over')
      fold(dragged, 'closed')
    }
  }, [dragged])
  const [busy, setBusy] = useState(false)
  const [draftFolder, setDraftFolder] = useState<boolean | File>(false)
  const reorder = useReorder()
  const qRef = useRef(query),
    bootRef = useRef(boot),
    selRef = useRef(0)
  const searchRef = useRef<HTMLInputElement>(null)
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const revision = useRef(0),
    detailRequest = useRef(0),
    searchToken = useRef(0),
    limit = useRef(50)
  const firstRun = useRef(false)
  const prevQuery = useRef<Query>(DEFAULT)
  const busyFeeds = useRef(new Set<number>())
  const flash = useCallback((message: string, undo?: UndoMove) => {
    setUndoMove(undo || null)
    clearTimeout(timeout.current)
    setNotice(message)
    timeout.current = setTimeout(
      () => {
        setNotice('')
        setUndoMove(null)
      },
      undo ? 6500 : 3100,
    )
  }, [])
  const select = useCallback(async (id: number) => {
    const token = ++detailRequest.current
    selRef.current = id
    setChosen(id)
    if (!id) {
      setDoc(null)
      return
    }
    const d = await run<Doc>('get', { id })
    if (token === detailRequest.current) setDoc(d)
  }, [])
  const load = useCallback(
    async (o: LoadOptions = {}) => {
      const token = ++revision.current
      const q = qRef.current
      const [meta, data] = await Promise.all([run<Boot>('boot'), run<Listing>('list', { ...q, offset: 0 })])
      if (token !== revision.current) return
      for (let n = 50; n < Math.min(limit.current, data.total); n += 50) {
        const next = await run<Listing>('list', { ...q, offset: n })
        if (token !== revision.current) return
        data.items.push(...next.items)
      }
      const preferred = o.prefer ?? (o.reset ? 0 : selRef.current)
      // A background insert can push the current article onto the next
      // page. Keep the reader (and its unsaved note) mounted in that case.
      if (
        o.external &&
        preferred &&
        data.items.length < data.total &&
        !data.items.some((x) => x.id === preferred)
      ) {
        const more = await run<Listing>('list', { ...q, offset: data.items.length })
        if (token !== revision.current) return
        data.items.push(...more.items)
        limit.current = Math.max(data.items.length, limit.current)
      }
      const next = data.items.find((x) => x.id === preferred)?.id || data.items[0]?.id || 0
      if (o.animate) reorder.remember()
      bootRef.current = meta
      setBoot(meta)
      setListing(data)
      if (!(o.external && selRef.current && !data.items.some((x) => x.id === selRef.current)))
        await select(next)
      if (!next) setFocus(false)
    },
    [select],
  )
  function browseFolders() {
    searchToken.current++
    setSearch(qRef.current.search)
    setFocus(false)
    setDrawer(false)
    setShelf('browse')
  }
  function backToLibrary() {
    setShelf(null)
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>('.side [data-show-shelf]')?.focus({ preventScroll: true }),
    )
  }
  async function navigate(next: Partial<Query>, prefer?: number) {
    setShelf(null)
    const q = { ...DEFAULT, ...next }
    setDrawer(false)
    setSearch(q.search)
    setFocus(false)
    setWarning('')
    setQuery(q)
    qRef.current = q
    searchToken.current++
    limit.current = 50
    if (reorder.ref.current) reorder.ref.current.scrollTop = 0
    try {
      await load({ prefer, reset: true })
    } catch (e) {
      flash(reason(e))
    }
  }
  const change = (view: View) => void navigate({ view })
  function close() {
    setWarning('')
    setOverlay(null)
    setDraftFolder(false)
  }
  function askFolder(name = '') {
    setFolder(name)
    setTone(boot.folders.find((f) => f.name === name)?.tone ?? boot.folders.length % 5)
    setValue(name)
    setRemoveGroup(false)
    setWarning('')
    setOverlay('folder')
  }
  async function saveFolder() {
    if (busy || (!removeGroup && unchangedFolder)) return
    setBusy(true)
    try {
      const to = removeGroup ? '' : value.trim()
      if (!removeGroup && !to) throw Error('请填写文件夹名称')
      await run('folder', { from: folder, to, tone })
      close()
      if (browsing || folder === to) {
        if (folder && qRef.current.view === 'folder' && qRef.current.folder === folder) {
          const next = to ? { ...qRef.current, folder: to } : DEFAULT
          qRef.current = next
          setQuery(next)
        }
        await load()
        if (browsing) {
          shelfPosition.current.active = to
          if (to && folder !== to) shelfPosition.current.filter = ''
          setShelfRevision((v) => v + 1)
        }
      } else await navigate(to ? { view: 'folder', folder: to } : { view: 'queue' })
      flash(
        removeGroup
          ? '文件夹已移除，文章仍保留'
          : folder === to
            ? '已更新文件夹颜色'
            : folder
              ? '文件夹已改名'
              : '已创建文件夹',
      )
    } catch (e) {
      setWarning(reason(e))
    } finally {
      setBusy(false)
    }
  }
  function capture(input?: Initial) {
    setIncoming(input ?? { ...blank, mode: qRef.current.kind === 'chat' ? 'chat' : 'links' })
    setOverlay('capture')
  }
  function subscriptions() {
    setWarning('')
    setOverlay('subscriptions')
  }
  const refresh = useCallback(
    async (ids: number[]) => {
      const fresh = ids.filter((id) => !busyFeeds.current.has(id))
      if (!fresh.length) return
      fresh.forEach((id) => busyFeeds.current.add(id))
      setActive(new Set(busyFeeds.current))
      let added = 0,
        failed = 0,
        history = 0
      const queue = [...fresh]
      async function worker() {
        let id
        while ((id = queue.shift()) != null) {
          try {
            const r = await run<{ added: number; first: boolean; seen: number }>('refresh', { id })
            added += r.added
            if (r.first) history += r.seen
          } catch {
            failed++
          } finally {
            busyFeeds.current.delete(id)
            setActive(new Set(busyFeeds.current))
          }
        }
      }
      await Promise.all([worker(), worker()])
      await load()
      if (qRef.current.view === 'feed' && !bootRef.current.feeds.some((f) => f.id === qRef.current.feed))
        await navigate({ view: 'updates' })
      flash(
        [
          added
            ? '新增 ' + added + ' 篇'
            : history
              ? '已读取 ' + history + ' 条历史记录'
              : failed === fresh.length
                ? '刷新未成功'
                : '没有新文章',
          failed ? failed + ' 个来源失败，请查看管理订阅' : '',
        ]
          .filter(Boolean)
          .join(' · '),
      )
    },
    [flash, load],
  )
  useEffect(() => {
    let cancelled = false
    async function init() {
      try {
        const data = await run<Boot>('boot')
        if (!data.seeded) {
          await run<AddResult>('add', {
            entries: data.counts.all === 0 ? starter : [],
            source: '起步选读',
            seed: true,
          })
        }
        if (cancelled) return
        await load({ reset: true })
        setReady(true)
        const due = await run<number[]>('due')
        if (!cancelled && due.length) void refresh(due).catch((e) => flash(reason(e)))
      } catch (e) {
        setFail(reason(e))
      }
    }
    if (!firstRun.current) {
      firstRun.current = true
      void init()
    }
    return () => {
      cancelled = true
      clearTimeout(timeout.current)
    }
  }, [])
  useEffect(() => {
    if (!ready || !isTauri()) return
    let disposed = false
    const receive = () => {
      if (disposed) return
      void load({ external: true }).catch((e) => flash(reason(e)))
    }
    const listener = listen('glosscase-x-capture', receive)
    void listener.catch((e) => flash(reason(e)))
    return () => {
      disposed = true
      void listener.then((stop) => stop()).catch(() => {})
    }
  }, [ready, load, flash])
  useEffect(() => {
    if (!ready || !boot.feeds.length) return
    let lastCheck = Date.now()
    const check = () => {
      if (document.visibilityState === 'hidden' || Date.now() - lastCheck < 60000) return
      lastCheck = Date.now()
      void run<number[]>('due')
        .then((ids) => {
          if (ids.length) return refresh(ids)
        })
        .catch((e) => flash(reason(e)))
    }
    const interval = setInterval(check, 15 * 60 * 1000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', check)
    }
  }, [ready, boot.feeds.length, flash, refresh])
  function find(s: string) {
    if (s.trim()) setShelf(null)
    setSearch(s)
    const seq = ++searchToken.current
    if (!s.trim()) {
      if (qRef.current.view === 'search') void navigate(prevQuery.current)
      return
    }
    if (qRef.current.view !== 'search') prevQuery.current = qRef.current
    setTimeout(() => {
      if (seq === searchToken.current) void navigate({ view: 'search', search: s })
    }, 180)
  }
  useLayoutEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if (
        !ready ||
        document.documentElement.classList.contains('moving-file') ||
        overlay ||
        document.querySelector('[aria-modal=true]') ||
        e.defaultPrevented ||
        (e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]')
      )
        return
      const text = e.clipboardData?.getData('text/plain') || ''
      const html = e.clipboardData?.getData('text/html')
      if (!text && !html) return
      e.preventDefault()
      capture({ text, anchors: html ? fromHtml(html) : [] })
    }
    const keys = (e: KeyboardEvent) => {
      if (
        overlay ||
        !ready ||
        document.documentElement.classList.contains('moving-file') ||
        e.isComposing ||
        e.defaultPrevented ||
        document.querySelector('[aria-modal=true]') ||
        document.querySelector('.pop>.menu')
      )
        return
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === 'k') {
          e.preventDefault()
          setFocus(false)
          requestAnimationFrame(() => {
            searchRef.current?.focus()
            searchRef.current?.select()
          })
        }
        if (e.key.toLowerCase() === 'n') {
          e.preventDefault()
          capture()
        }
        return
      }
      if (e.key === 'Escape') {
        if (drawer) {
          setDrawer(false)
          return
        }
        if (browsing) {
          backToLibrary()
          return
        }
        if (focus) setFocus(false)
        else if (search) {
          find('')
          searchRef.current?.blur()
        }
      }
      if ((e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]')) return
      if (['ArrowDown', 'ArrowUp'].includes(e.key) && !shelf && !focus && listing.items.length) {
        e.preventDefault()
        step(e.key === 'ArrowDown' ? 1 : -1)
      }
    }
    document.addEventListener('paste', paste)
    document.addEventListener('keydown', keys)
    return () => {
      document.removeEventListener('paste', paste)
      document.removeEventListener('keydown', keys)
    }
  })
  async function done(res: AddResult, toFetch: number[], target: Destination) {
    close()
    const showQueue = target === 'queue' && res.queued.length > 0
    const alreadyQueued = showQueue ? res.queued.length - res.enqueued : 0
    await navigate({ view: showQueue ? 'queue' : 'all' }, showQueue ? res.queued[0] : res.ids[0])
    flash(
      [
        showQueue && res.enqueued
          ? '已加入待读清单 ' + res.enqueued + ' 条'
          : target === 'library'
            ? res.added
              ? '已存入文库 ' + res.added + ' 条'
              : '已在文库中'
            : '',
        target === 'queue' && res.archived ? res.archived + ' 条已读内容保留在归档中，可点「放回待读」' : '',
        alreadyQueued ? alreadyQueued + ' 条已在待读清单中' : '',
        res.invalid ? '忽略 ' + res.invalid + ' 条无效链接' : '',
      ]
        .filter(Boolean)
        .join(' · '),
    )
    if (toFetch.length) await completeTitles(toFetch)
  }
  async function completeTitles(toFetch?: number[]) {
    if (titling) return
    setTitling(true)
    try {
      const tasks = toFetch ?? (await run<number[]>('pending-titles'))
      if (!tasks.length) {
        flash('当前收藏的标题已齐全')
        return
      }
      let failed = 0
      async function worker() {
        let id
        while ((id = tasks.shift()))
          try {
            await run('fetch', { id, onlyTitle: true })
          } catch {
            failed++
          }
      }
      await Promise.all([worker(), worker()])
      await load()
      if (failed) flash(failed + ' 条未能补全标题，链接都已保留')
      else if (!toFetch) flash('标题已补全')
    } catch (e) {
      flash(reason(e))
    } finally {
      setTitling(false)
    }
  }
  async function patch(id: number, data: Record<string, unknown>) {
    await run('change', { ...data, id })
    await load({ animate: true })
    if (data.hidden === true) flash(doc?.saved ? '已移到回收站，可在本地资料库中恢复' : '已忽略这篇更新')
    if (data.queued === true) flash('已加入待读清单')
    if (data.queued === false) flash('已移出待读，仍可在「全部内容」中查看')
    if (data.stage === 'done') flash('已归档，可在已读归档中查看')
    if (data.stage === 'later') flash('已放回待读清单')
  }
  useFolderDrop(
    (id, target) => {
      const row = listing.items.find((v) => v.id === id)
      if (!row || row.hidden || row.saved === null) return
      if ('queued' in target) {
        if (!row.queued) void patch(id, target).catch((e) => flash(reason(e)))
        return
      }
      const to = target.folder
      if (row.folder === to || !boot.folders.some((f) => f.name === to)) return
      void patch(id, { folder: to })
        .then(() => flash('已移至「' + to + '」', { id, from: row.folder, to }))
        .catch((e) => flash(reason(e)))
    },
    (open) => setShelf((previous) => (open ? 'drop' : previous === 'drop' ? null : previous)),
  )
  async function undoFolderMove(op: UndoMove) {
    setUndoMove(null)
    try {
      const item = await run<Doc>('get', { id: op.id })
      if (item.hidden || item.folder !== op.to || (op.from && !boot.folders.some((f) => f.name === op.from))) {
        flash('文件夹已变化，保留当前归类')
        return
      }
      await patch(op.id, { folder: op.from })
      flash('已撤销移动')
    } catch (e) {
      flash(reason(e))
    }
  }
  function toggleDensity() {
    reorder.remember()
    setDense(!dense)
    localStorage.setItem('gc-list', dense ? 'regular' : 'dense')
  }
  function incomingTarget(e: DragEvent<HTMLElement>) {
    return (e.target as Element).closest<HTMLElement>(dropSelector) ?? e.currentTarget
  }
  function onDrop(e: DragEvent<HTMLElement>) {
    e.preventDefault()
    drag(null)
    if (overlay || document.querySelector('[aria-modal=true]')) return
    const target = incomingTarget(e).dataset
    const folder = target.view === 'queue' ? '' : target.folder
    const file = e.dataTransfer.files?.[0]
    if (file) {
      if (/\.(opml|xml)$/i.test(file.name)) {
        setDraftFolder(file)
        subscriptions()
        return
      }
      capture({ text: '', anchors: [], file, folder })
      return
    }
    const text = e.dataTransfer.getData('text/plain') || e.dataTransfer.getData('text/uri-list')
    const html = e.dataTransfer.getData('text/html')
    const anchors = html ? fromHtml(html) : []
    if (text || anchors.length) capture({ text, anchors, folder })
  }
  const itemIndex = listing.items.findIndex((v) => v.id === chosen)
  function reveal(id: number) {
    setShelf(null)
    void select(id).catch((e) => flash(reason(e)))
    requestAnimationFrame(() =>
      reorder.ref.current?.querySelector('[data-row="' + id + '"]')?.scrollIntoView({ block: 'nearest' }),
    )
  }
  function step(delta: number) {
    const next = listing.items[itemIndex + delta]
    if (next) reveal(next.id)
    else if (delta > 0 && listing.items.length < listing.total) void nextPage(true)
  }
  async function nextPage(advance = false) {
    if (busy) return
    setBusy(true)
    const q = qRef.current
    try {
      const batch = await run<Listing>('list', { ...q, offset: listing.items.length })
      if (qRef.current === q) {
        limit.current += 50
        setListing((prev) => ({ total: batch.total, items: [...prev.items, ...batch.items] }))
        if (advance && batch.items[0]) reveal(batch.items[0].id)
      }
    } finally {
      setBusy(false)
    }
  }
  function navRow(view: View, icon: ReactNode, label: string, key: string | number = '', count?: number) {
    const current =
      !browsing &&
      (query.view === view || (view === 'updates' && ['digest', 'preview'].includes(query.view))) &&
      (view !== 'folder' || query.folder === key) &&
      (view !== 'feed' || query.feed === key)
    const item = (
      <button
        key={view + key}
        className={'nav-item' + (current ? ' chosen' : '')}
        data-view={view}
        aria-label={label}
        aria-current={current ? 'page' : undefined}
        onClick={() =>
          void navigate({
            view,
            folder: view === 'folder' ? String(key) : '',
            feed: view === 'feed' ? Number(key) : 0,
          })
        }
      >
        {icon}
        <span>{label}</span>
        {!!count && (
          <small>
            <RollingNumber value={count} />
          </small>
        )}
      </button>
    )
    return item
  }
  const view = query.view,
    folderNames = boot.folders.map((f) => f.name)
  const feed = boot.feeds.find((f) => f.id === query.feed)
  const listTitle =
    view === 'folder' ? query.folder : view === 'feed' ? feed?.name || labels.feed : labels[view]
  const recommended = view === 'digest' || view === 'preview'
  const discovery = view === 'updates' || recommended
  const subscription = discovery || view === 'feed'
  const noItems = empty[view] || ['这里还没有收藏', '点「添加待读」，粘贴链接、正文或对话。']
  const hasFilter = query.kind !== '' || query.matched
  const savedMode = !subscription && view !== 'trash'
  if (fail && !ready)
    return (
      <div className="startup" data-tauri-drag-region="">
        <FrameButtons />
        <img src="./mark.png" alt="" />
        <h2>未能打开本地资料库</h2>
        <p>{fail}</p>
        <button className="primary" onClick={() => location.reload()}>
          重新加载
        </button>
      </div>
    )
  if (!ready)
    return (
      <div className="startup" data-tauri-drag-region="">
        <FrameButtons />
        <img src="./mark.png" alt="" />
        <h2>GlossCase</h2>
      </div>
    )
  return (
    <main
      className={
        'workspace' +
        (railTransition ? ' animate-rail' : '') +
        (mini ? ' compact' : '') +
        (focus ? ' focused' : '') +
        (browsing ? ' browsing' : '') +
        (dragged ? ' external-drop' : '') +
        (drawer ? ' drawer' : '')
      }
      onDrop={onDrop}
      onDragOver={(e) => {
        e.preventDefault()
        if (!overlay && !document.querySelector('[aria-modal=true]')) drag(incomingTarget(e))
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) drag(null)
      }}
    >
      <Topbar
        compact={mini}
        backToLibrary={browsing ? backToLibrary : undefined}
        toggle={toggleRail}
        focus={focus}
        index={itemIndex}
        count={listing.total}
        step={step}
        canNext={itemIndex >= 0 && itemIndex < listing.total - 1}
        inputRef={searchRef}
        search={browsing ? '' : search}
        find={find}
        results={listing.items}
        isCurrent={!browsing && query.view === 'search' && query.search === search}
        select={reveal}
        capture={(mode) => capture(mode ? { ...blank, mode } : undefined)}
        newFolder={() => askFolder()}
        subscribe={() => {
          setDraftFolder(true)
          subscriptions()
        }}
      />
      {drawer && <button className="drawer-shade" aria-label="关闭侧栏" onClick={() => setDrawer(false)} />}
      <aside id="library-sidebar" className="side" aria-label="侧边栏">
        <nav ref={markers.rail} aria-label="文库导航">
          <span className="rail-ink" ref={markers.current} />
          <span className="rail-hover" ref={markers.hover} />
          <div className="side-group">
            <div className="group-title">
              <span>我的文库</span>
            </div>
            {navigation.map(([key, icon]) =>
              navRow(key, <MotionIcon type={icon} size={22} />, labels[key], '', boot.counts[key]),
            )}
          </div>
          <div className="side-group">
            <div className="group-title">
              <button
                aria-label="文件夹"
                onClick={() => toggleGroups(!groupVisible)}
                aria-expanded={groupVisible}
              >
                文件夹 <ChevronDown />
              </button>
              <button
                className="icon"
                onClick={() => askFolder()}
                data-tip="新建文件夹"
                aria-label="新建文件夹"
              >
                <Plus />
              </button>
            </div>
            <button
              className={'nav-item shelf-link' + (browsing ? ' chosen' : '')}
              data-show-shelf=""
              data-view="folders"
              aria-label="文件夹总览"
              aria-current={browsing ? 'page' : undefined}
              onClick={browseFolders}
            >
              <MotionIcon type="folders" size={23} />
              <span>文件夹总览</span>
            </button>
            <div className="fold-group" aria-hidden={!groupVisible && !mini} inert={!groupVisible && !mini}>
              <div>
                {boot.folders.map((f) => (
                  <div className="folder-row" key={f.name} data-folder={f.name}>
                    {navRow('folder', <FolderMark index={f.tone} />, f.name, f.name, f.count)}
                    <button
                      className="folder-manage icon"
                      aria-label={'管理文件夹 ' + f.name}
                      onClick={() => askFolder(f.name)}
                    >
                      <Ellipsis />
                    </button>
                  </div>
                ))}
                {!boot.folders.length && (
                  <button className="nav-item" onClick={() => askFolder()}>
                    <MotionIcon type="folderAdd" size={22} />
                    <span>新建文件夹</span>
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="side-group">
            <div className="group-title">
              <button onClick={() => toggleSources(!sourcesVisible)} aria-expanded={sourcesVisible}>
                订阅 <ChevronDown />
              </button>
              <button
                data-tip="添加订阅"
                aria-label="添加订阅"
                className="icon"
                onClick={() => {
                  setDraftFolder(true)
                  subscriptions()
                }}
              >
                <Plus />
              </button>
            </div>
            {navRow('updates', <MotionIcon type="rss" size={22} />, labels.updates, '', boot.counts.updates)}
            <div className="fold-group" aria-hidden={!sourcesVisible && !mini} inert={!sourcesVisible && !mini}>
              <div>
                {boot.feeds.map((f) =>
                  navRow(
                    'feed',
                    active.has(f.id) ? (
                      <RefreshCw size={15} className="loading" />
                    ) : (
                      <Brand size={16} url={f.url} />
                    ),
                    f.name,
                    f.id,
                  ),
                )}
              </div>
            </div>
            <button
              className="nav-item"
              aria-label="管理订阅"
              onClick={() => {
                setDraftFolder(false)
                subscriptions()
              }}
            >
              <MotionIcon type="sliders" size={21} />
              <span>管理订阅</span>
            </button>
          </div>
        </nav>
        <button className="local" onClick={() => setOverlay('local')} aria-label="本地资料库">
          <span className="db-mark">
            <HardDrive size={17} />
            <i />
          </span>
          <span className="local-label">
            <b>本地资料库</b>
            <small>
              {active.size
                ? '正在同步 ' + active.size + ' 个来源'
                : '已保存 ' + boot.counts.all.toLocaleString() + ' 篇'}
            </small>
          </span>
          <MotionIcon type="settings" size={21} />
        </button>
      </aside>
      {shelf && (
        <FolderShelf
          revision={shelfRevision}
          folders={boot.folders}
          targeting={shelf === 'drop'}
          position={shelfPosition}
          flash={flash}
          edit={askFolder}
          open={(name) => {
            void navigate({ view: 'folder', folder: name })
            requestAnimationFrame(() =>
              document.querySelector<HTMLElement>('.folder-up')?.focus({ preventScroll: true }),
            )
          }}
        />
      )}
      <section
        id="article-list"
        className={'collection' + (!listing.items.length && !doc ? ' no-items' : '')}
        aria-label="文章清单"
        aria-hidden={browsing}
        inert={browsing}
      >
        <div className="collection-title">
          {view === 'folder' && (
            <button
              className="icon folder-up"
              onClick={browseFolders}
              aria-label="返回文件夹总览"
              data-tip="返回文件夹总览"
            >
              <ChevronLeft />
            </button>
          )}
          <h2 title={listTitle}>{listTitle}</h2>
          <span className="count">
            <RollingNumber value={listing.total} />
          </span>
          <div className="spacer" />
          {view === 'queue' && (
            <button
              className="icon queue-add"
              aria-label="向待读清单添加内容"
              data-tip="添加链接、正文或对话"
              onClick={() => capture()}
            >
              <Plus />
            </button>
          )}
          {subscription && (
            <button
              className="icon"
              data-tip="刷新订阅"
              aria-label="刷新订阅"
              onClick={() =>
                boot.feeds.length
                  ? void refresh(feed ? [feed.id] : boot.feeds.map((f) => f.id))
                  : subscriptions()
              }
              disabled={!!active.size}
            >
              <MotionIcon type="refresh" play={!!active.size} size={21} />
            </button>
          )}
          <button
            className="icon density"
            data-tip={dense ? '标准列表' : '紧凑列表'}
            aria-label={dense ? '标准列表' : '紧凑列表'}
            aria-pressed={dense}
            onClick={toggleDensity}
          >
            {dense ? <Rows3 /> : <List />}
          </button>
          {!recommended && (
            <Pop label="排序与筛选" styleClass="sort-menu" trigger={<ArrowDownWideNarrow />}>
              {(hide) => (
                <>
                  <div className="menu-heading">排序方式</div>
                  {sorting.map(([id, description]) => (
                    <button
                      key={id}
                      className="menuitem"
                      onClick={() => {
                        hide()
                        void navigate({ ...query, sort: id }, chosen)
                      }}
                    >
                      {subscription && id === 'new' ? '最近发布' : description}
                      {query.sort === id && <Check className="end-item" />}
                    </button>
                  ))}
                  {view === 'folder' && (
                    <>
                      <hr />
                      <button
                        className="menuitem"
                        onClick={() => {
                          hide()
                          askFolder(query.folder)
                        }}
                      >
                        <PenLine />
                        管理文件夹
                      </button>
                    </>
                  )}
                </>
              )}
            </Pop>
          )}
        </div>
        {discovery ? (
          <div className="filters">
            <Tabs<'updates' | 'digest' | 'preview'>
              value={view}
              label="订阅内容"
              change={(dest) => change(dest)}
              options={[
                ['updates', '全部更新'],
                ['digest', '今日精选'],
                ['preview', '往期试排'],
              ]}
            />
          </div>
        ) : (
          <div className="filters">
            <Tabs<Kind | ''>
              value={query.kind}
              change={(kind) => void navigate({ ...query, kind })}
              label="内容类型"
              options={[
                ['', '全部'],
                ['article', '文章'],
                ['paper', '论文'],
                ['post', '帖子'],
                ['chat', '对话'],
              ]}
            />
          </div>
        )}
        {discovery && (
          <div className="topic">
            <button
              onClick={() => {
                setValue(boot.topic)
                setOverlay('topic')
              }}
            >
              <SlidersHorizontal size={14} />
              {boot.topic || '设置关注词'}
            </button>
            {boot.topic && !recommended && (
              <button
                className={query.matched ? 'green' : ''}
                onClick={() => void navigate({ ...query, matched: !query.matched })}
              >
                {query.matched ? '显示全部' : '仅看命中'}
              </button>
            )}
          </div>
        )}
        {recommended && (
          <p className="digest-hint">
            {view === 'preview' ? '从已同步的订阅试排，不计入更新。' : '最近 24 小时发现，最多 5 篇。'}
            {boot.topic ? '仅选命中关注词的内容。' : '每个来源至多 2 篇。'}
          </p>
        )}
        {feed && (
          <div className="topic">
            <span>{feed.failure || '包含历史文章，收藏后进入待读。'}</span>
          </div>
        )}
        <div className={'rows' + (dense ? ' dense' : '')} ref={reorder.ref}>
          {listing.items.map((row) => (
            <ListItem
              key={row.id}
              row={row}
              selected={chosen === row.id}
              choose={() => void select(row.id)}
              star={() => void patch(row.id, { star: !row.star }).catch((e) => flash(reason(e)))}
            />
          ))}
          {!listing.items.length && (
            <Empty
              title={hasFilter ? '没有符合筛选条件的内容' : noItems[0]}
              icon={subscription ? <Rss /> : view === 'search' ? <Search /> : <Bookmark />}
              action={
                hasFilter ? (
                  <button
                    className="muted-btn"
                    onClick={() => void navigate({ ...query, kind: '', matched: false })}
                  >
                    清除筛选
                  </button>
                ) : subscription ? (
                  <button className="muted-btn" onClick={subscriptions}>
                    管理订阅
                  </button>
                ) : savedMode && ['queue', 'all', 'folder'].includes(view) ? (
                  <button className="muted-btn" onClick={() => capture()}>
                    添加文章或对话
                  </button>
                ) : null
              }
            >
              {hasFilter ? '试试其他类型，或清除当前筛选。' : noItems[1]}
            </Empty>
          )}
          {listing.total > listing.items.length && (
            <button className="load-more" disabled={busy} onClick={() => void nextPage()}>
              继续加载 · 剩余 {listing.total - listing.items.length} 条
            </button>
          )}
        </div>
        <ListDivider />
      </section>
      {doc && (
        <Reader
          key={doc.id + '-' + view}
          doc={doc}
          behindShelf={browsing}
          initialNotes={view === 'notes'}
          inQueueView={view === 'queue'}
          folders={folderNames}
          patch={(data) => patch(doc.id, data as Record<string, unknown>)}
          reload={load}
          flash={flash}
          focus={focus}
          toggleFocus={() => setFocus(!focus)}
        />
      )}
      {overlay === 'capture' && (
        <Capture
          initial={incoming}
          folders={folderNames}
          current={incoming.folder ?? (!browsing && view === 'folder' ? query.folder : '')}
          close={close}
          done={(r, ids, target) => void done(r, ids, target)}
        />
      )}
      {overlay === 'subscriptions' && (
        <Sources
          initial={draftFolder}
          boot={boot}
          close={close}
          reload={async () => {
            await load()
            if (view === 'feed' && !bootRef.current.feeds.some((f) => f.id === query.feed)) change('updates')
          }}
          refresh={refresh}
          active={active}
          flash={flash}
          open={(id) => {
            close()
            void navigate({ view: 'feed', feed: id })
          }}
        />
      )}
      {overlay === 'folder' && (
        <Modal title={removeGroup ? '移除文件夹' : folder ? '管理文件夹' : '新建文件夹'} onClose={close}>
          {removeGroup ? (
            <p className="hint">移除「{folder}」后，文章、阅读进度和笔记继续保留在文库。</p>
          ) : (
            <input
              data-autofocus
              aria-label="文件夹名称"
              placeholder="文件夹名称"
              className="field"
              maxLength={60}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) void saveFolder()
              }}
            />
          )}
          {!removeGroup && (
            <div className="folder-colour" role="radiogroup" aria-label="文件夹颜色">
              {folderPalette.map((item, i) => (
                <label key={item.name} title={item.name}>
                  <input
                    className="sr-only"
                    type="radio"
                    name="folder-tone"
                    checked={tone === i}
                    onChange={() => setTone(i)}
                    aria-label={item.name}
                  />
                  <FolderMark index={i} size={30} />
                  {tone === i && (
                    <span>
                      <Check size={10} strokeWidth={3.5} />
                    </span>
                  )}
                </label>
              ))}
            </div>
          )}
          {warning && <p className="error">{warning}</p>}
          <div className="footer">
            {folder && !removeGroup && (
              <button className="danger quiet push-left" onClick={() => setRemoveGroup(true)}>
                <MotionIcon type="trash" size={21} />
                移除文件夹
              </button>
            )}
            <button className="muted-btn" onClick={close}>
              取消
            </button>
            <button
              className={'primary ' + (removeGroup ? 'warn' : '')}
              onClick={() => void saveFolder()}
              disabled={busy || (!removeGroup && (!value.trim() || unchangedFolder))}
            >
              {removeGroup ? '确认移除' : folder ? '保存' : '创建文件夹'}
            </button>
          </div>
        </Modal>
      )}
      {overlay === 'topic' && (
        <Modal title="设置关注词" onClose={close}>
          <p className="hint">
            用逗号分隔，最多 15
            组。标题、来源或摘要命中任意词即可。今日精选和往期试排会参考命中词、发布时间、来源数，以及文章是否提到实验或案例。
          </p>
          <input
            className="field"
            data-autofocus
            aria-label="关注词"
            maxLength={280}
            placeholder="Agent, 评测, Harness"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <div className="footer">
            <button className="muted-btn" onClick={close}>
              取消
            </button>
            <button
              className="primary"
              onClick={() =>
                void run('topic', { text: value })
                  .then(() => {
                    close()
                    void navigate({ ...query, matched: !recommended && !!value.trim() })
                  })
                  .catch((e) => flash(reason(e)))
              }
            >
              应用筛选
            </button>
          </div>
        </Modal>
      )}
      {overlay === 'extension' && <XExtension close={close} />}
      {overlay === 'local' && (
        <Modal title="本地资料库" onClose={close}>
          <div className="about">
            <Database />
            <div>
              <b>GlossCase · {version}</b>
              <p>
                已保存 {boot.counts.all} 篇内容，{boot.counts.notes} 篇有笔记。数据保存在本机的 SQLite 资料库。
              </p>
            </div>
          </div>
          <p className="hint">
            当前版本会在启动和使用期间检查到期订阅，间隔 4
            小时。退出后不常驻。共读使用复制与粘贴，未连接云端模型。
          </p>
          <button className="menuitem" onClick={() => setOverlay('extension')}>
            <Puzzle size={18} />
            X 浏览器扩展
            <ChevronRight className="end-item" />
          </button>
          <button
            className="menuitem"
            onClick={() => {
              close()
              change('trash')
            }}
          >
            <MotionIcon type="trash" size={21} />
            回收站 · {boot.trash}
            <ChevronRight className="end-item" />
          </button>
          <button
            className="menuitem"
            disabled={titling}
            onClick={() => {
              close()
              void completeTitles()
            }}
          >
            <RefreshCw size={16} />
            {titling ? '正在补全…' : '联网补全缺失的标题（最多 60 条）'}
          </button>
          <button
            className="menuitem"
            onClick={() =>
              void backup()
                .then((ok) => {
                  if (ok) flash('资料库已备份')
                })
                .catch((e) => flash(reason(e)))
            }
          >
            <MotionIcon type="download" size={21} />
            备份资料库到文件
            <ChevronRight className="end-item" />
          </button>
          <p className="hint">备份包含文章、讨论与批注。请妥善保管。</p>
        </Modal>
      )}
      <FloatingHelp compact={mini} />
      {notice && (
        <DynamicToast message={notice} onUndo={undoMove ? () => void undoFolderMove(undoMove) : undefined} />
      )}
      {dragged && (
        <div className="drag-guide drop" role="status">
          <Archive size={17} />
          <strong>
            {dragged.dataset.view === 'queue'
              ? '松开后预览并加入待读'
              : dragged.dataset.folder
                ? '松开后预览并归入「' + dragged.dataset.folder + '」'
                : '松开后预览文件或链接，可拖到指定文件夹'}
          </strong>
        </div>
      )}
    </main>
  )
}

function ListItem({
  row,
  selected,
  choose,
  star,
}: {
  row: Row
  selected: boolean
  choose: () => void
  star: () => void
}) {
  return (
    <div className={'row-wrap' + (selected ? ' picked' : '')} data-row={row.id}>
      <div className="row-surface">
        <button
          className="row-button"
          data-home={row.folder}
          data-queued={row.queued}
          data-movable={!row.hidden && row.saved !== null ? row.id : undefined}
          onClick={choose}
          aria-pressed={selected}
          aria-label={row.title}
        >
          {!row.hidden && row.saved !== null && (
            <svg className="row-grip" viewBox="0 0 16 27" aria-hidden="true" fill="currentColor">
              <circle cx="4" cy="4" r="2.7" />
              <circle cx="12" cy="4" r="2.7" />
              <circle cx="4" cy="13.5" r="2.7" />
              <circle cx="12" cy="13.5" r="2.7" />
              <circle cx="4" cy="23" r="2.7" />
              <circle cx="12" cy="23" r="2.7" />
            </svg>
          )}
          <strong>{row.title}</strong>
          <div className="byline">
            <Brand url={row.url} kind={row.kind} size={16} />
            <span>{row.site || kinds[row.kind]}</span>
            {row.folder && (
              <>
                <i />
                <span className="row-topic">{row.folder}</span>
              </>
            )}
            {row.notesCount > 0 && (
              <span className="row-notes">
                <MotionIcon type="notes" size={15} />
                {row.notesCount}
              </span>
            )}
          </div>
          {row.reason && (
            <small className="why" title={row.reason}>
              {row.published ? prettyDate(row.published) + ' · ' : ''}
              {row.reason}
            </small>
          )}
          {row.progress > 0 && row.progress < 100 && (
            <div className="progress">
              <div style={{ width: row.progress + '%' }} />
            </div>
          )}
        </button>
        {!row.hidden && (
          <button
            className={'icon row-star ' + (row.star ? 'starred' : '')}
            data-tip={row.star ? '取消星标' : '加星标'}
            aria-label={row.title + (row.star ? ' 取消星标' : ' 加星标')}
            onClick={star}
          >
            {row.star ? <MotionIcon type="star" play size={21} /> : <Star size={15} />}
          </button>
        )}
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
