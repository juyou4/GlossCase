import { useEffect, useLayoutEffect, useRef, useState, useId, type ReactNode } from 'react'
import { moveMenuPill } from './motion/Surfaces'
import { MessageSquare, FileText, Globe2, X, Rss, BookOpenText, Check } from 'lucide-react'
import { hostOf } from './parsing'

export const mac = /Mac|iPhone|iPad/.test(navigator.platform)
export const modKey = mac ? '⌘' : 'Ctrl'
export function Brand({ url, size = 18, kind }: { url: string; size?: number; kind?: string }) {
  const h = hostOf(url)
  const mapping: Record<string, string> = {
    'openai.com': 'openai',
    'anthropic.com': 'anthropic',
    'google.com': 'google',
    'developers.googleblog.com': 'google',
    'dora.dev': 'google',
    'deepmind.google': 'gemini',
    'github.com': 'github',
    'claude.ai': 'claude',
    'huggingface.co': 'huggingface',
  }
  const name = mapping[h] || mapping[h.split('.').slice(-2).join('.')]
  const style = { width: size, height: size, minWidth: size }
  if (name)
    return (
      <span className={'brand ' + name} style={style}>
        <img draggable={false} alt="" src={'./brands/' + name + '.svg'} />
      </span>
    )
  return (
    <span className="brand" style={style}>
      {!url && kind === 'article' ? (
        <FileText size={size - 1} />
      ) : !url ? (
        <MessageSquare size={size - 1} />
      ) : h === 'x.com' ? (
        <svg viewBox="0 0 24 24" fill="currentColor">
          <path d="M2.4 2.5H8.9L14 9.3l6-6.8h2.1l-7.1 8.1 7.3 10.9h-6.4l-5.4-7.7-6.7 7.7H1.6l7.9-9L2.4 2.5Zm3 1.5 11.3 16h2.6L8 4Z" />
        </svg>
      ) : h === 'cursor.com' ? (
        <svg viewBox="0 0 24 24">
          <path d="M12 1 22 7 22 18 12 23 2 18 2 7Z" fill="#252827" />
          <path d="M12 3 4.3 7.2 12 11.5 19.7 7.2Z" fill="#eee" />
          <path d="M4 8.6 11.3 12.6 11.3 20.4 4 16.6Z" fill="#acaeac" />
          <path d="M12.8 12.6 20 8.6 20 16.6 12.8 20.4Z" fill="#5f605f" />
        </svg>
      ) : h === 'arxiv.org' ? (
        <FileText color="#a33a2b" size={size} />
      ) : h === 'bestblogs.dev' ? (
        <Rss color="#d57a45" size={size} />
      ) : h ? (
        <span
          className="initial"
          style={{
            fontSize: size * 0.69,
            background: ['#655944', '#527b73', '#67618e', '#58698a'][h.length % 4],
          }}
        >
          {h.slice(0, 1).toUpperCase()}
        </span>
      ) : (
        <Globe2 size={size} />
      )}
    </span>
  )
}
export const folderPalette = [
  { name: '晴蓝', tones: ['#8BC8FF', '#62ABFC', '#478EF3'] },
  { name: '藤紫', tones: ['#C7AAFF', '#AE8FF8', '#8B6FF3'] },
  { name: '杏橙', tones: ['#FFCF80', '#FFB756', '#EC944A'] },
  { name: '松绿', tones: ['#80DED4', '#53BFB3', '#41A399'] },
  { name: '莓粉', tones: ['#FF9FBA', '#F67E9B', '#D86189'] },
  { name: '雾灰', tones: ['#DDE1E9', '#BDC5D1', '#919AAC'] },
  { name: '石墨', tones: ['#9198A7', '#596375', '#414A5A'] },
]

export function folderTones(index: number) {
  return (folderPalette[index] ?? folderPalette[0]).tones
}

// Use the same three layers for open and closed folders.
export function FolderMark({ index, size = 21 }: { index: number; size?: number }) {
  const [light, mid, deep] = folderTones(index)
  const id = 'folder' + useId().replace(/\W/g, '')
  return (
    <svg className="folder-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor={light} />
          <stop offset="1" stopColor={mid} />
        </linearGradient>
      </defs>
      <path
        data-layer="back"
        fill={deep}
        d="M2.1 9.2C2.1 5.55 3.7 3.65 7.28 3.65H8.24C10.06 3.65 10.7 4.19 11.88 5.48C12.75 6.42 13.54 6.62 15.28 6.62H16.6C20.08 6.62 21.72 8.19 21.72 11.65V15.3C21.72 18.86 20.08 20.46 16.45 20.46H7.38C3.74 20.46 2.1 18.86 2.1 15.3Z"
      />
      <g data-layer="paper">
        <rect x="4.1" y="8.2" width="15.8" height="10.2" rx="2.2" fill="white" opacity=".94" />
        <path d="M7 10.7h9M7 13h5" stroke={mid} strokeWidth=".85" strokeLinecap="round" />
      </g>
      <path
        data-layer="front"
        fill={'url(#' + id + ')'}
        stroke={mid}
        strokeWidth=".55"
        d="M2.24 13.3C2.24 10.4 3.6 9.35 6.52 9.35H17.5C20.41 9.35 21.68 10.4 21.68 13.3L21.68 15.3C21.68 18.86 20.08 20.46 16.45 20.46H7.38C3.74 20.46 2.24 18.86 2.24 15.3Z"
      />
    </svg>
  )
}
export function Modal({
  title,
  onClose,
  children,
  wide = false,
  onSubmit,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
  onSubmit?: () => void
}) {
  const card = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  const submit = useRef(onSubmit)
  submit.current = onSubmit
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const field = card.current?.querySelector<HTMLElement>('[data-autofocus]')
    ;(field || card.current)?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.isComposing) return
      if (e.key === 'Escape') {
        e.stopPropagation()
        close.current()
      }
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && submit.current) {
        e.stopPropagation()
        e.preventDefault()
        submit.current()
      }
      if (e.key === 'Tab') {
        const nodes = [
          ...card.current!.querySelectorAll<HTMLElement>(
            'button:not(:disabled),input:not(:disabled),textarea,select,[tabindex="0"]',
          ),
        ].filter((x) => x.offsetParent)
        const end = nodes[nodes.length - 1]
        if (e.shiftKey && document.activeElement === nodes[0]) {
          e.preventDefault()
          end?.focus()
        } else if (!e.shiftKey && document.activeElement === end) {
          e.preventDefault()
          nodes[0]?.focus()
        }
      }
    }
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('keydown', key, true)
      before?.focus({ preventScroll: true })
    }
  }, [])
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={card}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={'modal' + (wide ? ' wide' : '')}
      >
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon" aria-label="关闭" onClick={onClose}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
export function Pop({
  label,
  trigger,
  children,
  styleClass = '',
  align = 'end',
}: {
  label: string
  trigger: ReactNode
  children: (close: () => void) => ReactNode
  styleClass?: string
  align?: string
}) {
  const [show, set] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = menuRef.current
    if (!show || !el) return
    el.style.marginLeft = ''
    const r = el.getBoundingClientRect()
    const pad = 10
    if (r.left < pad) el.style.marginLeft = Math.ceil(pad - r.left) + 'px'
    else if (r.right > window.innerWidth - pad)
      el.style.marginLeft = Math.floor(window.innerWidth - pad - r.right) + 'px'
  }, [show])
  useEffect(() => {
    if (!show) return
    const check = (e: PointerEvent | FocusEvent) => {
      if (!ref.current?.contains(e.target as Node)) set(false)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.isComposing) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        set(false)
        ref.current?.querySelector<HTMLButtonElement>('.trigger')?.focus()
        return
      }
      if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return
      const all = Array.from(
        ref.current?.querySelectorAll<HTMLButtonElement>('button.menuitem:not(:disabled)') ?? [],
      )
      if (!all.length) return
      const i = all.indexOf(document.activeElement as HTMLButtonElement)
      e.preventDefault()
      e.stopPropagation()
      all[
        e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? all.length - 1
            : i < 0
              ? e.key === 'ArrowUp'
                ? all.length - 1
                : 0
              : (i + all.length + (e.key === 'ArrowUp' ? -1 : 1)) % all.length
      ].focus()
    }
    document.addEventListener('pointerdown', check, true)
    document.addEventListener('focusin', check, true)
    document.addEventListener('keydown', esc, true)
    return () => {
      document.removeEventListener('pointerdown', check, true)
      document.removeEventListener('focusin', check, true)
      document.removeEventListener('keydown', esc, true)
    }
  }, [show])
  return (
    <div className={'pop ' + styleClass} ref={ref}>
      <button
        className="icon trigger"
        data-tip={label}
        aria-label={label}
        aria-expanded={show}
        onClick={() => set(!show)}
      >
        {trigger}
      </button>
      {show && (
        <div
          ref={menuRef}
          className={'menu ' + align}
          onPointerOver={(e) => moveMenuPill(e.currentTarget, e.target)}
          onPointerLeave={(e) => moveMenuPill(e.currentTarget, null)}
          onFocus={(e) => moveMenuPill(e.currentTarget, e.target)}
        >
          <i className="menu-ink" />
          {children(() => set(false))}
        </div>
      )}
    </div>
  )
}
export function Empty({
  title,
  children,
  icon = <BookOpenText />,
  action,
}: {
  title: string
  children: ReactNode
  icon?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="empty">
      <span className="empty-icon">{icon}</span>
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  )
}
export function FieldCheck({ checked }: { checked: boolean }) {
  return (
    <span className={'tick' + (checked ? ' on' : '')}>{checked && <Check size={12} strokeWidth={3} />}</span>
  )
}
export function fileText(file: File, limit = 12_000_000) {
  if (file.size > limit) throw Error('文件超过 ' + Math.round(limit / 1e6) + ' MB，请分批导入')
  return file.text()
}
