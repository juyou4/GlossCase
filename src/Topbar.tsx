import { useEffect, useState, useRef, type RefObject } from 'react'
import { ThemePicker } from './ThemePicker'
import { getCurrentWindow } from '@tauri-apps/api/window'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CornerDownLeft,
  FileText,
  Link2,
  Minus,
  Plus,
  Search,
  Square,
  X,
  Copy,
} from 'lucide-react'
import { Brand, Pop, mac, modKey } from './Common'
import { MotionIcon, RollingNumber } from './motion/Motion'
import { LiveKbd } from './motion/Controls'
import type { CaptureMode, Row } from './model'

const native = !!(window as unknown as { __TAURI_INTERNALS__?: { metadata?: { currentWindow?: object } } })
  .__TAURI_INTERNALS__?.metadata?.currentWindow
export const windowsDesktop = native && /Win/.test(navigator.platform)
const desktop = windowsDesktop ? getCurrentWindow() : null
export function FrameButtons() {
  const [max, setMax] = useState(false)
  useEffect(() => {
    if (!desktop) return
    const update = () =>
      void desktop
        .isMaximized()
        .then(setMax)
        .catch(() => {})
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  if (!desktop) return null
  return (
    <div className="frame-buttons" aria-label="窗口控制">
      <button aria-label="最小化" onClick={() => void desktop.minimize()}>
        <Minus size={15} />
      </button>
      <button aria-label={max ? '还原窗口' : '最大化'} onClick={() => void desktop.toggleMaximize()}>
        {max ? <Copy size={12} /> : <Square size={12} />}
      </button>
      <button aria-label="关闭窗口" className="frame-close" onClick={() => void desktop.close()}>
        <X size={16} />
      </button>
    </div>
  )
}

type TopProps = {
  backToLibrary?: () => void
  compact: boolean
  toggle: () => void
  focus: boolean
  index: number
  count: number
  step: (n: number) => void
  canNext: boolean
  inputRef: RefObject<HTMLInputElement | null>
  search: string
  find: (s: string) => void
  results: Row[]
  isCurrent: boolean
  select: (id: number) => void
  capture: (mode?: CaptureMode) => void
  newFolder: () => void
  subscribe: () => void
}

function QuickSearch({ p }: { p: TopProps }) {
  const [open, show] = useState(false)
  const [hover, setHover] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const value = p.search.trim()
  const commands = [
    { icon: <Link2 />, label: '添加文章链接', shortcut: modKey + ' N', action: () => p.capture('links') },
    {
      icon: <MotionIcon type="chat" size={21} />,
      label: '保存一段对话',
      shortcut: '',
      action: () => p.capture('chat'),
    },
    { icon: <MotionIcon type="folderAdd" size={21} />, label: '新建文件夹', shortcut: '', action: p.newFolder },
    { icon: <MotionIcon type="rss" size={21} />, label: '添加订阅', shortcut: '', action: p.subscribe },
  ]
  const suggestions = value
    ? (p.isCurrent ? p.results.slice(0, 6) : []).map((row) => ({
        icon: <Brand url={row.url} kind={row.kind} size={19} />,
        label: row.title,
        shortcut: row.site,
        action: () => p.select(row.id),
      }))
    : commands
  const which = Math.min(hover, suggestions.length - 1)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) show(false)
    }
    document.addEventListener('pointerdown', close, true)
    return () => document.removeEventListener('pointerdown', close, true)
  }, [open])
  function pick(n: number) {
    if (!suggestions[n]) return
    show(false)
    p.inputRef.current?.blur()
    suggestions[n].action()
  }
  return (
    <div className="search-slot" data-tauri-drag-region="">
      <div
        ref={root}
        className={'smart-search' + (open ? ' expanded' : '')}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) show(false)
        }}
      >
        <label className="search">
          <MotionIcon type="search" size={21} play={open} />
          <input
            ref={p.inputRef}
            aria-label="搜索文库"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={open ? 'quick-options' : undefined}
            aria-activedescendant={open && which >= 0 ? 'suggestion-' + which : undefined}
            spellCheck={false}
            autoComplete="off"
            value={p.search}
            placeholder="搜索文库"
            onFocus={() => {
              show(true)
              setHover(0)
            }}
            onClick={() => show(true)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                show(false)
                p.find('')
                e.currentTarget.blur()
              }
              if (e.key === 'Enter' && open) {
                e.preventDefault()
                pick(which)
              }
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault()
                e.stopPropagation()
                show(true)
                if (suggestions.length)
                  setHover((which + (e.key === 'ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length)
              }
            }}
            onChange={(e) => {
              setHover(0)
              show(true)
              p.find(e.target.value)
            }}
          />
          {p.search ? (
            <button
              className="icon"
              aria-label="清空搜索"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                p.find('')
                setHover(0)
                p.inputRef.current?.focus()
              }}
            >
              <X />
            </button>
          ) : (
            <LiveKbd mod={modKey} />
          )}
        </label>
        {open && (
          <div id="quick-results" className="suggestions">
            <div className="suggest-title">{!value ? '快捷操作' : p.isCurrent ? '搜索结果' : '正在搜索…'}</div>
            <div
              id="quick-options"
              className="suggest-items"
              role="listbox"
              aria-label={value ? '搜索结果' : '快捷操作'}
            >
              {!!suggestions.length && (
                <i className="suggest-marker" style={{ transform: 'translateY(' + which * 40 + 'px)' }} />
              )}
              {suggestions.map((s, i) => (
                <button
                  className={'suggestion' + (which === i ? ' active' : '')}
                  role="option"
                  aria-selected={which === i}
                  key={i}
                  id={'suggestion-' + i}
                  tabIndex={-1}
                  onPointerMove={() => setHover(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(i)}
                >
                  {s.icon}
                  <span>{s.label}</span>
                  {s.shortcut && <small>{s.shortcut}</small>}
                  {which === i && <CornerDownLeft size={13} />}
                </button>
              ))}
              {value && p.isCurrent && !suggestions.length && (
                <div className="search-nothing">
                  <Search size={17} />
                  没找到匹配项
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export function Topbar(p: TopProps) {
  const compactLabel = p.compact ? '展开侧栏' : '收起侧栏'
  return (
    <header
      className={'titlebar' + (windowsDesktop ? ' native-windows' : '') + (native && mac ? ' native-mac' : '')}
      data-tauri-drag-region=""
    >
      <div className="wordmark" data-tauri-drag-region="">
        <img src="./mark.png" width={28} height={28} draggable={false} alt="" />
        <strong>GlossCase</strong>
        {!p.focus && (
          <button
            className="icon rail-toggle"
            data-tip={compactLabel}
            aria-label={compactLabel}
            aria-expanded={!p.compact}
            aria-controls="library-sidebar"
            onClick={p.toggle}
          >
            <MotionIcon type="sidebar" size={23} />
          </button>
        )}
      </div>
      <div className="history" data-tauri-drag-region="">
        {p.backToLibrary ? (
          <button
            className="back-library"
            aria-label="返回文库"
            data-tip="返回文库 · Esc"
            onClick={p.backToLibrary}
          >
            <ChevronLeft size={18} />
            <span>返回文库</span>
          </button>
        ) : (
          <>
            <button
              className="icon"
              data-tip="上一篇 · ↑"
              aria-label="上一篇"
              disabled={p.index <= 0}
              onClick={() => p.step(-1)}
            >
              <ChevronLeft />
            </button>
            <button
              className="icon"
              data-tip="下一篇 · ↓"
              aria-label="下一篇"
              disabled={!p.canNext}
              onClick={() => p.step(1)}
            >
              <ChevronRight />
            </button>
            {p.count > 0 && p.index >= 0 && (
              <span>
                <RollingNumber value={p.index + 1} /> <i>/</i> <RollingNumber value={p.count} />
              </span>
            )}
          </>
        )}
      </div>
      <QuickSearch p={p} />
      <div className="title-actions" data-tauri-drag-region="">
        <ThemePicker />
        <div className="create-split">
          <button
            className="create-button"
            aria-label="添加待读"
            data-tip={'添加文章或对话到待读 · ' + modKey + ' N'}
            onClick={() => p.capture()}
          >
            <Plus size={17} />
            <span>添加待读</span>
          </button>
          <Pop label="更多新建方式" trigger={<ChevronDown />} styleClass="create-menu">
            {(close) => (
              <>
                <button
                  className="menuitem"
                  onClick={() => {
                    close()
                    p.capture('links')
                  }}
                >
                  <Link2 />
                  添加链接 <kbd>{modKey} N</kbd>
                </button>
                <button
                  className="menuitem"
                  onClick={() => {
                    close()
                    p.capture('article')
                  }}
                >
                  <FileText />
                  添加文章正文
                </button>
                <button
                  className="menuitem"
                  onClick={() => {
                    close()
                    p.capture('chat')
                  }}
                >
                  <MotionIcon type="chat" size={21} />
                  保存对话
                </button>
                <hr />
                <button
                  className="menuitem"
                  onClick={() => {
                    close()
                    p.newFolder()
                  }}
                >
                  <MotionIcon type="folderAdd" size={21} />
                  新建文件夹
                </button>
                <button
                  className="menuitem"
                  onClick={() => {
                    close()
                    p.subscribe()
                  }}
                >
                  <MotionIcon type="rss" size={21} />
                  添加订阅
                </button>
              </>
            )}
          </Pop>
        </div>
      </div>
      <FrameButtons />
    </header>
  )
}
