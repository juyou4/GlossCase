import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
} from 'react'
import {
  ArrowDownWideNarrow,
  ArrowDownToLine,
  Check,
  ChevronDown,
  Ellipsis,
  FolderOpen,
  Search,
  X,
} from 'lucide-react'
import { Brand, Empty, Pop, folderTones } from './Common'
import { MotionIcon, RollingNumber } from './motion/Motion'
import { run, reason } from './bridge'
import { kinds, type Boot, type FolderPreview, type Flash } from './model'
import { fold } from './motion/folderMotion'
import { coverPath } from './covers'

const orders = [
  ['default', '创建顺序'],
  ['name', '名称'],
  ['count', '收藏数量'],
  ['recent', '最近收藏'],
] as const
type Order = (typeof orders)[number][0]
export type ShelfPosition = { top: number; active: string; filter: string }
type ShelfProps = {
  folders: Boot['folders']
  targeting: boolean
  position: RefObject<ShelfPosition>
  revision: number
  open: (name: string) => void
  edit: (name?: string) => void
  flash: Flash
}

const lip =
  'M0 .146Q0 0 .083 0H.292C.334 0 .35 .007 .379 .046L.409 .087C.438 .126 .453 .131 .49 .131H.915Q1 .131 1 .275V.835Q1 1 .91 1H.09Q0 1 0 .835Z'
// Shared, scalable tab and pocket contours. The front is deliberately lower
// than the page title so a folder can be identified even without its colour.
function Contours() {
  return (
    <svg className="case-contours" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="case-back" clipPathUnits="objectBoundingBox">
          <path d="M0 .075 Q0 0 .084 0H.30C.34 0 .35 .003 .38 .023L.412 .045C.439 .064 .45 .065 .484 .065H.92Q1 .065 1 .135V.92Q1 1 .91 1H.09Q0 1 0 .92Z" />
        </clipPath>
        <clipPath id="case-lip" clipPathUnits="objectBoundingBox">
          <path d={lip} />
        </clipPath>
      </defs>
    </svg>
  )
}

function PagePreview({ article, artwork }: { article: FolderPreview; artwork: string | null }) {
  const withImage = article.kind !== 'chat' && artwork !== 'none'
  return (
    <span className="case-sheet">
      <span className="case-byline">
        <Brand url={article.url} kind={article.kind} size={15} />
        <span>{article.site || kinds[article.kind]}</span>
      </span>
      <strong>{article.title}</strong>
      {withImage && (
        <img
          className="case-cover"
          alt=""
          draggable={false}
          loading="lazy"
          src={coverPath(article, artwork === 'lake' ? 'lake' : 'score')}
        />
      )}
      {article.excerpt && <span className="case-excerpt">{article.excerpt}</span>}
    </span>
  )
}

function navigateGrid(e: KeyboardEvent<HTMLDivElement>) {
  const item = e.target as HTMLElement
  if (!item.matches('.case-open')) return
  const grid = e.currentTarget
  const cells = Array.from(grid.querySelectorAll<HTMLButtonElement>('.case-open'))
  const index = cells.indexOf(item as HTMLButtonElement)
  const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length
  const target: Record<string, number> = {
    ArrowLeft: index - 1,
    ArrowRight: index + 1,
    ArrowUp: index - columns,
    ArrowDown: index + columns,
    Home: 0,
    End: cells.length - 1,
  }
  if (!(e.key in target)) return
  e.preventDefault()
  e.stopPropagation()
  cells[Math.max(0, Math.min(cells.length - 1, target[e.key]))]?.focus()
}

export function FolderShelf({ folders, targeting, position, revision, open, edit, flash }: ShelfProps) {
  const [previews, setPreviews] = useState<Map<string, FolderPreview>>(new Map())
  const [loaded, setLoaded] = useState(false)
  const [order, setOrder] = useState<Order>(
    () => orders.find(([key]) => key === localStorage.getItem('gc-folder-order'))?.[0] || 'default',
  )
  const [filter, setFilter] = useState(targeting ? '' : position.current.filter)
  const scroller = useRef<HTMLDivElement>(null)
  const artwork = localStorage.getItem('gc-artwork')
  const waiting = order === 'recent' && !loaded && folders.length > 0
  const search = folders.length >= 8 || !!filter
  useEffect(() => {
    let active = true
    if (folders.length)
      void run<FolderPreview[]>('folder-previews')
        .then((rows) => {
          if (active) setPreviews(new Map(rows.map((row) => [row.folder, row])))
        })
        .catch((e) => {
          if (active) flash('未能载入文件夹预览，' + reason(e))
        })
        .finally(() => {
          if (active) setLoaded(true)
        })
    return () => {
      active = false
    }
  }, [folders, flash])

  const list = useMemo(() => {
    const needle = filter.trim().toLocaleLowerCase()
    const items = folders
      .map((folder, index) => ({ ...folder, index, article: previews.get(folder.name) }))
      .filter((folder) => folder.name.toLocaleLowerCase().includes(needle))
    if (order === 'count') items.sort((a, b) => b.count - a.count)
    if (order === 'name') items.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }))
    if (order === 'recent')
      items.sort(
        (a, b) =>
          (b.article?.saved ?? 0) - (a.article?.saved ?? 0) || (b.article?.id ?? 0) - (a.article?.id ?? 0),
      )
    return items
  }, [folders, previews, order, filter])

  useLayoutEffect(() => {
    const root = scroller.current!
    if (targeting || waiting) return
    // Refresh the focus without replacing the tile under the pointer.
    // A rename may complete while a dragover is already in flight.
    const restore = () => {
      if (root.closest('.external-drop')) return
      root.scrollTop = position.current.top
      const selected = Array.from(root.querySelectorAll<HTMLButtonElement>('.case-open')).find(
        (b) => b.parentElement?.dataset.folder === position.current.active,
      )
      const next = selected || root.querySelector<HTMLButtonElement>('.case-open')
      next?.focus({ preventScroll: true })
      if (selected) selected.scrollIntoView({ block: 'nearest' })
    }
    if (filter === position.current.filter) {
      restore()
      return
    }
    setFilter(position.current.filter)
    const raf = requestAnimationFrame(restore)
    return () => cancelAnimationFrame(raf)
  }, [position, targeting, waiting, revision])

  function filterBy(text: string) {
    position.current.filter = text
    setFilter(text)
    if (scroller.current) scroller.current.scrollTop = 0
  }

  return (
    <section
      className={'folder-shelf' + (targeting ? ' choosing' : '')}
      aria-label="文件夹总览"
      data-sparse={folders.length <= 3 || undefined}
    >
      <Contours />
      <header className="shelf-tools">
        <h2>{targeting ? '移入文件夹' : '所有文件夹'}</h2>
        <span className="shelf-count">
          <RollingNumber value={list.length} />
        </span>
        <div className="spacer" />
        {!targeting && (
          <>
            {search && (
              <label className="case-find">
                <Search size={16} />
                <input
                  type="text"
                  placeholder="查找文件夹"
                  aria-label="查找文件夹"
                  value={filter}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && filter) {
                      e.preventDefault()
                      e.stopPropagation()
                      filterBy('')
                    }
                  }}
                  onChange={(e) => filterBy(e.target.value)}
                />
                {filter && (
                  <button className="icon" aria-label="清空文件夹搜索" onClick={() => filterBy('')}>
                    <X />
                  </button>
                )}
              </label>
            )}
            <Pop
              styleClass="shelf-order"
              label="文件夹排序"
              trigger={
                <>
                  <ArrowDownWideNarrow />
                  <span>{orders.find(([key]) => key === order)?.[1]}</span>
                  <ChevronDown />
                </>
              }
            >
              {(close) =>
                orders.map(([key, title]) => (
                  <button
                    key={key}
                    className="menuitem"
                    onClick={() => {
                      setOrder(key)
                      localStorage.setItem('gc-folder-order', key)
                      if (scroller.current) scroller.current.scrollTop = 0
                      close()
                    }}
                  >
                    {title}
                    {order === key && <Check className="end-item" />}
                  </button>
                ))
              }
            </Pop>
            <button className="muted-btn shelf-add" aria-label="在总览中新建文件夹" onClick={() => edit()}>
              <MotionIcon type="folderAdd" size={22} />
              新建文件夹
            </button>
          </>
        )}
      </header>
      <div
        className="folder-scroll"
        ref={scroller}
        onScroll={(e) => {
          if (!targeting) position.current.top = e.currentTarget.scrollTop
        }}
      >
        <div className="folder-grid" aria-busy={waiting} onKeyDown={navigateGrid}>
          {!waiting &&
            list.map(({ name, count, tone, index, article }, i) => (
              <div
                className="folder-tile"
                key={name}
                data-folder={name}
                style={
                  {
                    '--folder-tone': folderTones(tone)[1],
                    '--case-delay': Math.min(i, 7) * 22 + 'ms',
                  } as CSSProperties
                }
              >
                <button
                  className="case-open"
                  aria-label={'打开文件夹 ' + name}
                  aria-describedby={'folder-info-' + index}
                  tabIndex={targeting ? -1 : 0}
                  onPointerEnter={(e) => {
                    if (!targeting && e.pointerType !== 'touch') fold(e.currentTarget.parentElement!, 'peek')
                  }}
                  onPointerLeave={(e) => {
                    if (!targeting) fold(e.currentTarget.parentElement!, 'closed')
                  }}
                  onPointerDown={(e) => {
                    if (!targeting && e.button === 0) fold(e.currentTarget.parentElement!, 'open')
                  }}
                  onPointerUp={(e) => {
                    if (!targeting)
                      fold(e.currentTarget.parentElement!, e.pointerType === 'touch' ? 'closed' : 'peek')
                  }}
                  onPointerCancel={(e) => {
                    if (!targeting) fold(e.currentTarget.parentElement!, 'closed')
                  }}
                  onFocus={(e) => {
                    if (!targeting && e.currentTarget.matches(':focus-visible'))
                      fold(e.currentTarget.parentElement!, 'peek')
                  }}
                  onBlur={(e) => {
                    if (!targeting) fold(e.currentTarget.parentElement!, 'closed')
                  }}
                  onClick={() => {
                    if (!targeting) {
                      position.current.active = name
                      open(name)
                    }
                  }}
                >
                  <span className="case-form" aria-hidden="true">
                    <span className="case-back" />
                    {count > 0 ? (
                      <span className="case-pages">
                        {count > 2 && <span className="case-leaf rear" />}
                        {count > 1 && <span className="case-leaf middle" />}
                        {article ? (
                          <PagePreview article={article} artwork={artwork} />
                        ) : (
                          <span className="case-sheet" />
                        )}
                      </span>
                    ) : (
                      <span className="case-empty">
                        <FolderOpen strokeWidth={1.35} />
                      </span>
                    )}
                    <span className="pocket">
                      <span className="flap-pivot">
                        <span className="folder-flap">
                          <svg className="flap-rim" viewBox="0 0 1 1" preserveAspectRatio="none">
                            <path d={lip} vectorEffect="non-scaling-stroke" />
                          </svg>
                        </span>
                      </span>
                      <span className="case-caption">
                        <strong title={name}>{name}</strong>
                        <span>{count ? count.toLocaleString() + ' 篇' : '空文件夹'}</span>
                      </span>
                      <span className="case-drop">
                        <ArrowDownToLine size={21} />
                        <span>松开移入</span>
                      </span>
                    </span>
                  </span>
                </button>
                <span id={'folder-info-' + index} className="sr-only">
                  {count} 篇{article ? '，最近收藏 ' + article.title : ''}
                </span>
                {!targeting && (
                  <button
                    className="case-edit icon"
                    onClick={() => edit(name)}
                    aria-label={'编辑文件夹 ' + name}
                    data-tip="管理文件夹"
                  >
                    <Ellipsis />
                  </button>
                )}
              </div>
            ))}
        </div>
        {!waiting && !list.length && (
          <Empty
            icon={<FolderOpen />}
            title={folders.length ? '没有匹配的文件夹' : '还没有文件夹'}
            action={
              folders.length ? (
                <button className="muted-btn" onClick={() => filterBy('')}>
                  显示全部
                </button>
              ) : undefined
            }
          >
            {folders.length ? '试试名称中的其他字。' : '新建文件夹后，可以把文章直接拖进去。'}
          </Empty>
        )}
      </div>
    </section>
  )
}
