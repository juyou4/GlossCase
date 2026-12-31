import { useRef, useLayoutEffect, useId, type ReactNode } from 'react'
import { SpringHost, TwoEdgeSpring, TextMorph, applyBakedCSSToRoot, REDUCED } from './spring.js'
import bookmark from '../icons/07-bookmark.svg?raw'
import refresh from '../icons/04-refresh.svg?raw'
import copy from '../icons/11-copy.svg?raw'
import star from '../icons/06-star.svg?raw'
import search from '../icons/13-search.svg?raw'
import settings from '../icons/03-settings.svg?raw'
import sliders from '../icons/14-sliders.svg?raw'
import download from '../icons/09-download.svg?raw'
import theme from '../icons/24-theme.svg?raw'

import chat from '../icons/19-chat.svg?raw'
import trash from '../icons/12-trash.svg?raw'
import inbox from '../icons/gc-inbox.svg?raw'
import notes from '../icons/gc-notes.svg?raw'
import done from '../icons/gc-done.svg?raw'
import books from '../icons/gc-books.svg?raw'
import folders from '../icons/gc-folders.svg?raw'
import folderAdd from '../icons/gc-folder-add.svg?raw'
import rss from '../icons/gc-rss.svg?raw'
import read from '../icons/gc-read.svg?raw'
import sidebar from '../icons/gc-sidebar.svg?raw'
import palette from '../icons/gc-palette.svg?raw'

const assets = {
  bookmark,
  refresh,
  copy,
  search,
  star,
  settings,
  sliders,
  download,
  theme,
  chat,
  trash,
  inbox,
  notes,
  done,
  books,
  folders,
  folderAdd,
  rss,
  read,
  sidebar,
  palette,
}
// The library's standalone SVGs carry their own style blocks. Hand them to
// the document once, keeping button text clean and avoiding a style per row.
const styles = document.createElement('style')
styles.id = 'glosscase-icon-motion'
for (const key of Object.keys(assets) as (keyof typeof assets)[]) {
  assets[key] = assets[key].replace(/<style>([\s\S]*?)<\/style>/g, (_, css: string) => {
    styles.append(css.replaceAll('infinite', '1 both'))
    return ''
  })
}
document.getElementById(styles.id)?.remove()
document.head.append(styles)
applyBakedCSSToRoot({ speed: 1.13, bounce: 0.76 })
export function MotionIcon({
  type,
  play = false,
  size = 21,
}: {
  type: keyof typeof assets
  play?: boolean
  size?: number
}) {
  const uid = 'icon' + useId().replace(/[^\w]/g, '')
  const ref = useRef<HTMLSpanElement>(null)
  // Finish one cycle on exit. Rewind on re-entry, so no mark freezes midway.
  useLayoutEffect(() => {
    const icon = ref.current
    const owner = icon?.closest('button,label')
    if (!owner || !icon || play || REDUCED) return
    const replay = () => {
      if (
        document.documentElement.classList.contains('moving-file') ||
        matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        return
      for (const animation of icon.getAnimations({ subtree: true })) {
        animation.currentTime = 0
        animation.play()
      }
    }
    const focus = () => {
      if (owner.matches(':focus-visible') || owner.matches('label')) replay()
    }
    owner.addEventListener('pointerenter', replay)
    owner.addEventListener('focusin', focus)
    return () => {
      owner.removeEventListener('pointerenter', replay)
      owner.removeEventListener('focusin', focus)
    }
  }, [type, play])
  // Only SVG files shipped with the application pass through this element.
  const raw = assets[type]
    .replace(/id="(ti-[^"]+)"/g, 'id="' + uid + '-$1"')
    .replace(/url\(#(ti-[^)]+)\)/g, 'url(#' + uid + '-$1)')
  return (
    <span
      ref={ref}
      style={{ width: size, height: size }}
      className={'motion-icon ' + (play ? 'act' : '')}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: raw }}
    />
  )
}

export function RollingNumber({ value }: { value: number }) {
  const holder = useRef<HTMLSpanElement>(null)
  const morph = useRef<InstanceType<typeof TextMorph> | null>(null)
  const previous = useRef(value)
  const text = value.toLocaleString()
  useLayoutEffect(() => {
    if (!morph.current) morph.current = new TextMorph(holder.current, text)
    else morph.current.set(text, { instant: REDUCED, roll: value > previous.current ? 1 : -1, stagger: 16 })
    previous.current = value
  }, [value, text])
  return (
    <span aria-label={text} className="numerals" role="img">
      <span ref={holder} aria-hidden="true" />
    </span>
  )
}
export function Tabs<T extends string>({
  options,
  value,
  change,
  label,
  skin = '',
}: {
  options: [T, ReactNode][]
  value: T
  change: (x: T) => void
  label: string
  skin?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const spring = useRef<InstanceType<typeof TwoEdgeSpring> | null>(null)
  const action = useRef((n: number) => {
    change(options[n][0])
  })
  action.current = (n) => {
    if (options[n] && options[n][0] !== value) change(options[n][0])
  }
  const index = options.findIndex(([v]) => v === value)
  useLayoutEffect(() => {
    const root = box.current!
    const pill = root.firstElementChild as HTMLElement
    let edges: InstanceType<typeof TwoEdgeSpring>
    const host = new SpringHost(
      () => {
        pill.style.transform = 'translate3d(' + edges.left + 'px,0,0)'
        pill.style.width = edges.width + 'px'
      },
      { speed: 1.2, bounce: 0.59 },
    )
    edges = new TwoEdgeSpring(host, 0, 0, 46)
    spring.current = edges
    const position = () => {
      const el = root.querySelector<HTMLButtonElement>('button[aria-pressed=true]')
      if (el)
        edges.jump(el.offsetLeft, el.offsetLeft + el.offsetWidth, Array.from(root.children).indexOf(el) - 1)
    }
    position()
    // Segmented control with projected release + rubber-band edges. Preserve
    // native clicks for pointers that never cross the four-pixel drag threshold.
    const buttons = () => Array.from(root.querySelectorAll<HTMLButtonElement>('button'))
    const nearest = (x: number) =>
      buttons().reduce(
        (acc, el, i) => {
          const d = Math.abs(el.offsetLeft + el.offsetWidth / 2 - x)
          return d < acc.dist ? { dist: d, i } : acc
        },
        { dist: Infinity, i: 0 },
      ).i
    let pressed = -1,
      origin = 0,
      begin = 0,
      last = 0,
      at = 0,
      velocity = 0,
      moved = false,
      skip = false
    function start(e: PointerEvent) {
      if (!e.isPrimary || e.button !== 0) return
      const target = (e.target as HTMLElement).closest('button')
      if (!target) return
      skip = false
      pressed = e.pointerId
      moved = false
      begin = last = e.clientX
      at = performance.now()
      velocity = 0
      origin = target.offsetLeft
      target.setPointerCapture(e.pointerId)
    }
    function drag(e: PointerEvent) {
      if (pressed !== e.pointerId) return
      const dx = e.clientX - begin
      if (!moved && Math.abs(dx) <= 4) return
      moved = true
      root.classList.add('dragging')
      const now = performance.now()
      velocity = velocity * 0.45 + (((e.clientX - last) * 1000) / Math.max(4, now - at)) * 0.55
      last = e.clientX
      at = now
      const els = buttons(),
        min = els[0].offsetLeft,
        max = els[els.length - 1].offsetLeft
      const raw = origin + dx,
        boundary = Math.max(min, Math.min(raw, max)),
        over = raw - boundary
      const left = boundary + (over * 0.26) / (1 + Math.abs(over) / 58)
      const hovered = nearest(left + edges.width / 2)
      const stretch = REDUCED ? 1 : 1 + Math.min(0.065, Math.abs(velocity) * 0.000058)
      const w = els[hovered].offsetWidth * stretch
      els.forEach((btn, i) => btn.classList.toggle('over', i === hovered))
      edges.jump(left, left + w, hovered)
    }
    function end(e: PointerEvent) {
      if (pressed !== e.pointerId) return
      pressed = -1
      if (!moved) return
      skip = true
      root.classList.remove('dragging')
      const els = buttons()
      els.forEach((b) => b.classList.remove('over'))
      if (e.type === 'pointercancel') {
        position()
        return
      }
      const loss = performance.now() - at > 70 ? 0 : 1
      const project = Math.max(-edges.width * 0.4, Math.min(edges.width * 0.4, velocity * 0.08 * loss))
      const n = nearest(edges.left + edges.width * 0.5 + project)
      if (REDUCED) edges.jump(els[n].offsetLeft, els[n].offsetLeft + els[n].offsetWidth, n)
      else edges.moveTo(els[n].offsetLeft, els[n].offsetLeft + els[n].offsetWidth, n)
      action.current(n)
    }
    function suppress(e: MouseEvent) {
      if (skip && e.detail) {
        skip = false
        e.preventDefault()
        e.stopPropagation()
      }
    }
    function keys(e: KeyboardEvent) {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
      const els = buttons()
      const k = els.indexOf(document.activeElement as HTMLButtonElement)
      const n =
        e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? els.length - 1
            : (k + (e.key === 'ArrowRight' ? 1 : -1) + els.length) % els.length
      e.preventDefault()
      e.stopPropagation()
      els[n].focus()
      action.current(n)
    }
    root.addEventListener('pointerdown', start)
    root.addEventListener('pointermove', drag)
    root.addEventListener('pointerup', end)
    root.addEventListener('pointercancel', end)
    root.addEventListener('click', suppress, true)
    root.addEventListener('keydown', keys)
    const observer = new ResizeObserver(position)
    observer.observe(root)
    return () => {
      root.removeEventListener('pointerdown', start)
      root.removeEventListener('pointermove', drag)
      root.removeEventListener('pointerup', end)
      root.removeEventListener('pointercancel', end)
      root.removeEventListener('click', suppress, true)
      root.removeEventListener('keydown', keys)
      observer.disconnect()
      host.destroy()
      spring.current = null
    }
  }, [])
  useLayoutEffect(() => {
    const el = box.current?.querySelector<HTMLButtonElement>('button[aria-pressed=true]')
    const v = spring.current
    if (!el || !v) return
    if (REDUCED) v.jump(el.offsetLeft, el.offsetLeft + el.offsetWidth, index)
    else v.moveTo(el.offsetLeft, el.offsetLeft + el.offsetWidth, index)
  }, [index, options.length])
  return (
    <div className={'tabs ' + skin} role="group" aria-label={label} ref={box}>
      <span className="travel" aria-hidden="true" />
      {options.map(([v, caption]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => change(v)}>
          {caption}
        </button>
      ))}
    </div>
  )
}

// FLIP reorder. Measure before changing data,
// then animate the surviving rows from their old screen coordinates.
export function useReorder() {
  const ref = useRef<HTMLDivElement>(null)
  const old = useRef<Map<string, number>>(new Map())
  function remember() {
    old.current.clear()
    if (!REDUCED)
      ref.current
        ?.querySelectorAll<HTMLElement>('[data-row]')
        .forEach((el) => old.current.set(el.dataset.row!, el.getBoundingClientRect().top))
  }
  useLayoutEffect(() => {
    if (!old.current.size) return
    const list = ref.current?.querySelectorAll<HTMLElement>('[data-row]')
    if (!list) return
    for (const el of list) {
      const first = old.current.get(el.dataset.row!)
      if (first == null) continue
      const dy = first - el.getBoundingClientRect().top
      if (Math.abs(dy) > 0.5)
        el.animate([{ transform: 'translate3d(0,' + dy + 'px,0)' }, { transform: 'translate3d(0,0,0)' }], {
          duration: 440,
          easing: 'cubic-bezier(.22,1,.36,1)',
        })
    }
    old.current.clear()
  })
  return { ref, remember }
}
