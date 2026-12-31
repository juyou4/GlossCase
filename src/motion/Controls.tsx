import { useEffect, useId, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { MotionIcon } from './Motion'
import { REDUCED, TextMorph } from './spring.js'

// Live Kbd.
// Physical keycaps that depress in real time on Ctrl/Cmd and K presses.
export function LiveKbd({ mod }: { mod: string }) {
  const [modDown, setModDown] = useState(false)
  const [kDown, setKDown] = useState(false)

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Control' || e.key === 'Meta') setModDown(true)
      if (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) {
        setModDown(true)
        setKDown(true)
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.key === 'Control' || e.key === 'Meta') setModDown(false)
      if (e.key.toLowerCase() === 'k') setKDown(false)
    }
    const clear = () => {
      setModDown(false)
      setKDown(false)
    }
    window.addEventListener('keydown', down, true)
    window.addEventListener('keyup', up, true)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('keydown', down, true)
      window.removeEventListener('keyup', up, true)
      window.removeEventListener('blur', clear)
    }
  }, [])

  return (
    <span className={'kbd-live' + (modDown && kDown ? ' combo' : '')} aria-hidden="true">
      <kbd className={modDown ? 'down' : ''}>{mod}</kbd>
      <kbd className={kDown ? 'down' : ''}>K</kbd>
    </span>
  )
}

// Copy Button.
// Morphs label via TextMorph and draws a crisp checkmark on copy confirmation.
export function CopyAction({
  label,
  doneLabel = '已复制',
  onCopy,
}: {
  label: string
  doneLabel?: string
  onCopy: () => void
}) {
  const [copied, setCopied] = useState(false)
  const slotRef = useRef<HTMLSpanElement>(null)
  const morphRef = useRef<InstanceType<typeof TextMorph> | null>(null)
  const timerRef = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (!slotRef.current) return
    if (!morphRef.current) morphRef.current = new TextMorph(slotRef.current, label)
    else morphRef.current.set(copied ? doneLabel : label, { instant: REDUCED, stagger: 12 })
  }, [copied, label, doneLabel])

  useEffect(() => () => window.clearTimeout(timerRef.current), [])

  function trigger() {
    onCopy()
    setCopied(true)
    window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setCopied(false), 1650)
  }

  return (
    <button
      type="button"
      className={'quiet copy-action' + (copied ? ' copied' : '')}
      aria-label={label}
      onClick={trigger}
    >
      <span className="copy-ico" aria-hidden="true">
        <span className="copy-ico-idle">
          <MotionIcon type="copy" size={18} />
        </span>
        <span className="copy-ico-done">
          <Check size={15} strokeWidth={2.6} />
        </span>
      </span>
      <span ref={slotRef} aria-hidden="true" />
    </button>
  )
}

// Theme Toggle.
// Unified SVG solar-eclipse morph: 8 rays bloom clockwise on day, retract into crescent moon on night.
const ANGLES = [0, 45, 90, 135, 180, 225, 270, 315]
export function ThemeEclipseIcon({ dark }: { dark: boolean }) {
  const maskId = 'eclipse-' + useId().replace(/\W/g, '')
  return (
    <svg className={'eclipse-ico' + (dark ? ' is-dark' : '')} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <mask id={maskId}>
          <rect x="0" y="0" width="24" height="24" fill="#fff" />
          <circle className="eclipse-cut" cx="16.2" cy="8.2" r="6.7" fill="#000" />
        </mask>
      </defs>
      <g>
        {ANGLES.map((deg, idx) => (
          <line
            key={deg}
            className="eclipse-ray"
            style={{
              ['--ang' as string]: deg + 'deg',
              ['--ray-delay' as string]: 90 + idx * 24 + 'ms',
            }}
            x1="12"
            y1="2.4"
            x2="12"
            y2="4.8"
            stroke="currentColor"
            strokeWidth="2.05"
            strokeLinecap="round"
          />
        ))}
      </g>
      <circle className="eclipse-disc" cx="12" cy="12" r="7.4" fill="currentColor" mask={'url(#' + maskId + ')'} />
      <circle className="eclipse-glint" cx="16.6" cy="7.5" r="1.2" fill="currentColor" />
    </svg>
  )
}
