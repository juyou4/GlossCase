import { useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { Check } from 'lucide-react'
import { Pop } from './Common'
import { MotionIcon, Tabs } from './motion/Motion'
import { ThemeEclipseIcon } from './motion/Controls'

const palettes = [
  ['graphite', '素墨'],
  ['paper', '暖纸'],
  ['mist', '雾蓝'],
  ['sage', '松青'],
  ['apricot', '陶茶'],
  ['rose', '烟玫'],
] as const
type Palette = (typeof palettes)[number][0]
type Mode = 'day' | 'night'
const root = document.documentElement
const saved = localStorage.getItem('gc-palette')
root.dataset.palette = palettes.find(([key]) => key === saved)?.[0] ?? 'graphite'
root.dataset.theme = localStorage.getItem('gc-theme') === 'night' ? 'night' : 'day'
const chromeColor = document.querySelector<HTMLMetaElement>('meta[name=theme-color]')
let unlock = 0

function updateColour() {
  if (chromeColor) chromeColor.content = getComputedStyle(root).backgroundColor
}
updateColour()

// Changing a palette should never leave an old foreground fading over a new
// background. Keep the existing day/night reveal for the one-click shortcut.
function recolour(change: () => void) {
  cancelAnimationFrame(unlock)
  root.classList.add('recolour')
  change()
  updateColour()
  unlock = requestAnimationFrame(() => {
    unlock = requestAnimationFrame(() => root.classList.remove('recolour'))
  })
}

function Miniature({ palette }: { palette: Palette }) {
  return (
    <span data-palette={palette} className="palette-preview" aria-hidden="true">
      <svg viewBox="0 0 96 62" fill="none">
        <rect x="6" y="6" width="5" height="5" rx="2" fill="var(--button)" />
        <rect x="14" y="7.5" width="11" height="2" rx="1" fill="var(--ink)" opacity=".55" />
        <rect x="34" y="6" width="30" height="5" rx="2.5" fill="var(--paper)" />
        <rect x="75" y="6" width="15" height="5" rx="2.5" fill="var(--button)" />
        <rect x="4" y="18" width="19" height="7" rx="3" fill="var(--highlight)" />
        <path d="M8 21.5H18" stroke="var(--accent)" strokeLinecap="round" strokeWidth="2" />
        <path
          d="M8 31.5H17 M8 39.5H14 M8 47.5H19"
          stroke="var(--icon)"
          strokeOpacity=".46"
          strokeLinecap="round"
          strokeWidth="2"
        />
        <rect x="27" y="15" width="64" height="42" rx="5" fill="var(--paper)" />
        <path d="M46 15V57" stroke="var(--edge)" strokeWidth=".65" />
        <rect x="30" y="20" width="13" height="9" rx="2" fill="var(--highlight)" />
        <path
          d="M32 34H41 M32 41H38 M32 48H41"
          stroke="var(--muted)"
          strokeOpacity=".32"
          strokeLinecap="round"
          strokeWidth="2"
        />
        <rect x="51" y="21" width="26" height="3.4" rx="1.7" fill="var(--ink)" opacity=".83" />
        <rect x="51" y="29" width="35" height="13" rx="3" fill="var(--soft)" />
        <path
          d="M51 37Q58 29 68 35T86 32V39Q86 42 83 42H54Q51 42 51 39Z"
          fill="var(--swatch)"
          opacity=".42"
        />
        <path
          d="M51 38Q58 42 68 37T86 37V39Q86 42 83 42H54Q51 42 51 39Z"
          fill="var(--swatch)"
          opacity=".68"
        />
        <path
          d="M52 47H84 M52 51H73"
          stroke="var(--icon)"
          strokeOpacity=".44"
          strokeLinecap="round"
          strokeWidth="1.7"
        />
      </svg>
    </span>
  )
}

function Choices({ value, choose }: { value: Palette; choose: (key: Palette) => void }) {
  const group = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    group.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus({ preventScroll: true })
  }, [])

  function navigate(e: KeyboardEvent<HTMLDivElement>) {
    const index = palettes.findIndex(([k]) => k === value)
    const length = palettes.length
    const columns = 3
    const keys: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      ArrowDown: index + columns,
      ArrowUp: index - columns,
      Home: 0,
      End: length - 1,
    }
    if (!(e.key in keys) || e.metaKey || e.ctrlKey || e.altKey) return
    e.preventDefault()
    e.stopPropagation()
    const next = (keys[e.key] + length) % length
    e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]')[next]?.focus()
    choose(palettes[next][0])
  }

  return (
    <div ref={group} className="palette-grid" role="radiogroup" aria-label="界面配色" onKeyDown={navigate}>
      {palettes.map(([id, name]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={value === id}
          tabIndex={value === id ? 0 : -1}
          onClick={() => choose(id)}
        >
          <Miniature palette={id} />
          <span className="palette-name">{name}</span>
          {value === id && (
            <span className="palette-check" aria-hidden="true">
              <Check size={11} strokeWidth={3} />
            </span>
          )}
        </button>
      ))}
    </div>
  )
}

export function ThemePicker() {
  const [palette, setPalette] = useState(root.dataset.palette as Palette)
  const [mode, setMode] = useState(root.dataset.theme as Mode)
  const dark = mode === 'night'
  const label = dark ? '切换到浅色模式' : '切换到深色模式'

  function choose(next: Palette) {
    if (next === palette) return
    recolour(() => {
      root.dataset.palette = next
      localStorage.setItem('gc-palette', next)
      setPalette(next)
    })
  }
  function change(next: Mode) {
    if (next === mode) return
    recolour(() => {
      root.dataset.theme = next
      localStorage.setItem('gc-theme', next)
      flushSync(() => setMode(next))
    })
  }
  function toggle(e: MouseEvent<HTMLButtonElement>) {
    const flip = () => change(dark ? 'day' : 'night')
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return flip()
    const r = e.currentTarget.getBoundingClientRect()
    const x = r.left + r.width / 2,
      y = r.top + r.height / 2
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
    const transition = document.startViewTransition(flip)
    void transition.ready
      .then(() => {
        root.animate(
          {
            clipPath: [
              'circle(0px at ' + x + 'px ' + y + 'px)',
              'circle(' + radius + 'px at ' + x + 'px ' + y + 'px)',
            ],
          },
          { duration: 410, easing: 'cubic-bezier(.32,.72,0,1)', pseudoElement: '::view-transition-new(root)' },
        )
      })
      .catch(() => {})
  }
  return (
    <div className="theme-tools">
      <Pop label="主题配色" styleClass="palette-pop" trigger={<MotionIcon type="palette" size={23} />}>
        {() => (
          <section aria-label="主题配色" className="palette-picker">
            <div className="palette-heading">
              <h2>主题配色</h2>
              <Tabs<Mode>
                label="明暗模式"
                skin="palette-mode"
                value={mode}
                change={change}
                options={[
                  ['day', '浅色'],
                  ['night', '深色'],
                ]}
              />
            </div>
            <Choices value={palette} choose={choose} />
          </section>
        )}
      </Pop>
      <button
        aria-label={label}
        data-tip={label}
        className="icon theme-switch"
        onClick={toggle}
        aria-pressed={dark}
      >
        <ThemeEclipseIcon dark={dark} />
      </button>
    </div>
  )
}
