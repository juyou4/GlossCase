import { useEffect, useLayoutEffect, useRef } from 'react'
import { REDUCED, SpringHost, TextMorph } from './spring.js'
import { Check, Undo2 } from 'lucide-react'

// Persistent 600Hz spring-driven sidebar active + hover highlight pills.
// Keeps velocity continuous across rapid nav clicks and hover sweeps.
export function useRailMotion(selection: string) {
  const rail = useRef<HTMLElement>(null)
  const current = useRef<HTMLSpanElement>(null)
  const hover = useRef<HTMLSpanElement>(null)
  const mounted = useRef<{
    root: HTMLElement
    sync: (instant?: boolean) => void
    cleanup: () => void
  } | null>(null)

  useLayoutEffect(() => {
    const root = rail.current,
      ink = current.current,
      shade = hover.current
    if (!root || !ink || !shade) {
      mounted.current?.cleanup()
      mounted.current = null
      return
    }
    if (mounted.current && mounted.current.root === root) {
      mounted.current.sync(false)
      return
    }
    mounted.current?.cleanup()

    let inkShown = false
    let shadeShown = false

    const host = new SpringHost(
      () => {
        ink.style.height = inkH.v.toFixed(2) + 'px'
        ink.style.transform = 'translate3d(0,' + inkY.v.toFixed(2) + 'px,0)'
        ink.style.opacity = inkO.v >= 0.995 ? '1' : inkO.v <= 0.005 ? '0' : inkO.v.toFixed(3)
        shade.style.height = shadeH.v.toFixed(2) + 'px'
        shade.style.transform = 'translate3d(0,' + shadeY.v.toFixed(2) + 'px,0)'
        shade.style.opacity = shadeO.v >= 0.995 ? '1' : shadeO.v <= 0.005 ? '0' : shadeO.v.toFixed(3)
      },
      { speed: 1.38, bounce: 0.28 },
    )
    const inkY = host.spring(0, 0.08)
    const inkH = host.spring(36, 0.08)
    const inkO = host.spring(0, 0.01)
    const shadeY = host.spring(0, 0.08)
    const shadeH = host.spring(36, 0.08)
    const shadeO = host.spring(0, 0.01)

    const measure = (button: HTMLElement | null) => {
      if (!button || !button.offsetHeight || button.closest('[aria-hidden="true"].fold-group')) return null
      return {
        y: button.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop,
        h: button.offsetHeight,
      }
    }

    const placeInk = (instant = false) => {
      const m = measure(root.querySelector<HTMLElement>('[aria-current="page"]'))
      if (!m) {
        inkShown = false
        if (instant || REDUCED) inkO.jump(0)
        else inkO.to(0, 'firm')
        return
      }
      if (instant || REDUCED || !inkShown) {
        inkY.jump(m.y)
        inkH.jump(m.h)
        inkO.jump(1)
      } else {
        inkY.to(m.y, 'snap')
        inkH.to(m.h, 'morph')
        inkO.to(1, 'snap')
      }
      inkShown = true
    }

    const placeShade = (button: HTMLElement | null) => {
      const m = measure(button)
      if (!m) {
        shadeShown = false
        if (REDUCED) shadeO.jump(0)
        else shadeO.to(0, 'firm')
        return
      }
      if (REDUCED || !shadeShown) {
        shadeY.jump(m.y)
        shadeH.jump(m.h)
        shadeO.jump(1)
      } else {
        shadeY.to(m.y, 'snap')
        shadeH.to(m.h, 'snap')
        shadeO.to(1, 'snap')
      }
      shadeShown = true
    }

    const move = (e: Event) => {
      const button = (e.target as HTMLElement).closest<HTMLElement>('.nav-item')
      placeShade(button)
    }
    const hide = () => placeShade(null)
    const ro = new ResizeObserver(() => {
      placeInk(true)
      hide()
    })
    ro.observe(root)
    root.querySelectorAll<HTMLElement>('.side-group').forEach((g) => ro.observe(g))
    placeInk(true)
    root.addEventListener('pointerover', move)
    root.addEventListener('pointerleave', hide)
    root.addEventListener('focusin', move)
    root.addEventListener('focusout', hide)

    const cleanup = () => {
      ro.disconnect()
      root.removeEventListener('pointerover', move)
      root.removeEventListener('pointerleave', hide)
      root.removeEventListener('focusin', move)
      root.removeEventListener('focusout', hide)
      host.destroy()
    }
    mounted.current = { root, sync: placeInk, cleanup }
  }, [selection])

  useEffect(
    () => () => {
      mounted.current?.cleanup()
      mounted.current = null
    },
    [],
  )

  return { rail, current, hover }
}

// Floating sidebar hints.
// 600Hz spring-driven position, width, scale and alpha; one pill survives across adjacent targets.
export function FloatingHelp({ compact }: { compact: boolean }) {
  const bubble = useRef<HTMLDivElement>(null)
  const label = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = bubble.current!,
      text = label.current!
    let timer = 0,
      hideTimer = 0
    let active: HTMLElement | null = null
    let orientation = ''
    let showing = false

    const host = new SpringHost(
      () => {
        const p = Math.max(0, Math.min(1, alpha.v))
        el.style.opacity = p >= 0.995 ? '1' : p <= 0.005 ? '0' : p.toFixed(3)
        el.style.width = Math.max(32, w.v).toFixed(2) + 'px'
        el.style.transform =
          'translate3d(' + x.v.toFixed(2) + 'px,' + y.v.toFixed(2) + 'px,0) scale(' + sc.v.toFixed(4) + ')'
        if (!showing && p < 0.01) el.hidden = true
      },
      { speed: 1.32, bounce: 0.35 },
    )
    const x = host.spring(0, 0.08)
    const y = host.spring(0, 0.08)
    const w = host.spring(60, 0.08)
    const sc = host.spring(0.93, 0.002)
    const alpha = host.spring(0, 0.005)

    function show(item: HTMLElement, side: boolean) {
      const caption = item.dataset.tip || item.ariaLabel || item.getAttribute('aria-label')
      if (!caption || !item.isConnected || active !== item) return
      const r = item.getBoundingClientRect()
      const direction = side ? 'side' : r.bottom + 46 > innerHeight ? 'up' : 'down'
      const reset = !showing || orientation !== direction
      orientation = direction
      el.hidden = false
      text.textContent = caption
      const targetW = Math.min(296, text.scrollWidth + 24)
      const targetX = side
        ? r.right + 10
        : Math.min(innerWidth - targetW - 7, Math.max(7, r.left + r.width * 0.5 - targetW * 0.5))
      const targetY = side ? r.top + r.height / 2 - 15 : direction === 'up' ? r.top - 37 : r.bottom + 7
      el.style.transformOrigin = side ? 'left center' : 'center top'
      if (reset || REDUCED) {
        x.jump(targetX)
        y.jump(targetY)
        w.jump(targetW)
        if (REDUCED) {
          sc.jump(1)
          alpha.jump(1)
        } else {
          sc.jump(0.93)
          alpha.jump(0)
          sc.to(1, 'pop')
          alpha.to(1, 'snap')
        }
      } else {
        const dir = targetY > y.v ? 5 : -5
        x.to(targetX, 'snap')
        y.to(targetY, 'snap')
        w.to(targetW, 'morph')
        sc.to(1, 'snap')
        alpha.to(1, 'snap')
        text.animate(
          [
            { opacity: 0.25, transform: 'translateY(' + dir + 'px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 190, easing: 'cubic-bezier(.22,1,.36,1)' },
        )
      }
      showing = true
    }

    function clear() {
      clearTimeout(timer)
      clearTimeout(hideTimer)
      active = null
      if (!showing) return
      showing = false
      if (REDUCED) {
        alpha.jump(0)
        el.hidden = true
      } else {
        sc.to(0.94, 'firm')
        alpha.to(0, 'firm')
      }
    }

    function track(e: Event) {
      const t = e.target as HTMLElement
      if (!(t instanceof Element) || document.documentElement.classList.contains('moving-file')) return
      const item = t.closest<HTMLElement>('[data-tip],.nav-item,.side .local')
      const side = !!item?.closest('.side') && compact
      if (!item || item.matches(':disabled,.trigger[aria-expanded="true"]') || (!item.dataset.tip && !side)) {
        if (active) {
          clearTimeout(timer)
          clearTimeout(hideTimer)
          active = null
          hideTimer = window.setTimeout(clear, 75)
        }
        return
      }
      if (active === item) return
      clearTimeout(timer)
      clearTimeout(hideTimer)
      active = item
      timer = window.setTimeout(() => show(item, side), showing ? 0 : side ? 100 : 380)
    }

    document.addEventListener('pointerover', track)
    document.addEventListener('pointerdown', clear, true)
    document.addEventListener('scroll', clear, true)
    document.addEventListener('keydown', clear)
    document.documentElement.addEventListener('pointerleave', clear)
    window.addEventListener('blur', clear)
    window.addEventListener('resize', clear)
    return () => {
      document.removeEventListener('pointerover', track)
      document.removeEventListener('pointerdown', clear, true)
      document.removeEventListener('scroll', clear, true)
      document.removeEventListener('keydown', clear)
      document.documentElement.removeEventListener('pointerleave', clear)
      window.removeEventListener('blur', clear)
      window.removeEventListener('resize', clear)
      clearTimeout(timer)
      clearTimeout(hideTimer)
      host.destroy()
      el.hidden = true
      el.style.opacity = '0'
    }
  }, [compact])
  return (
    <div ref={bubble} className="floating-help" hidden aria-hidden="true">
      <span ref={label} />
    </div>
  )
}

// Dynamic Toast.
// Persistent 600Hz spring pill: smoothly morphs width & diffs text via TextMorph
// across sequential updates (e.g. move -> undo) without tearing down the pill.
export function DynamicToast({ message, onUndo }: { message: string; onUndo?: () => void }) {
  const pill = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLSpanElement>(null)
  const morphRef = useRef<InstanceType<typeof TextMorph> | null>(null)
  const springRef = useRef<{
    host: InstanceType<typeof SpringHost>
    w: ReturnType<InstanceType<typeof SpringHost>['spring']>
    s: ReturnType<InstanceType<typeof SpringHost>['spring']>
    y: ReturnType<InstanceType<typeof SpringHost>['spring']>
    initialized: boolean
  } | null>(null)
  const prevMsg = useRef('')

  useLayoutEffect(() => {
    const el = pill.current
    if (!el) return
    const host = new SpringHost(
      () => {
        if (!pill.current) return
        const st = pill.current.style
        if (w.v > 0) st.width = w.v.toFixed(1) + 'px'
        st.transform = 'translate3d(-50%,' + y.v.toFixed(2) + 'px,0) scale(' + s.v.toFixed(4) + ')'
      },
      { speed: 1.25, bounce: 0.42 },
    )
    const w = host.spring(0, 0.25)
    const s = host.spring(1, 0.001)
    const y = host.spring(0, 0.08)
    springRef.current = { host, w, s, y, initialized: false }
    return () => {
      host.destroy()
      springRef.current = null
    }
  }, [])

  useLayoutEffect(() => {
    const el = pill.current
    const face = inner.current
    const slot = textRef.current
    const sp = springRef.current
    if (!el || !face || !slot || !sp) return

    if (!morphRef.current) {
      morphRef.current = new TextMorph(slot, message)
    } else if (message !== prevMsg.current) {
      morphRef.current.set(message, { instant: REDUCED, stagger: 10 })
    }
    prevMsg.current = message

    const maxW = Math.max(180, window.innerWidth - 56)
    const targetW = Math.min(maxW, Math.ceil(face.scrollWidth))

    if (!sp.initialized || REDUCED) {
      sp.initialized = true
      sp.w.jump(targetW)
      if (REDUCED) {
        sp.y.jump(0)
        sp.s.jump(1)
      } else {
        sp.y.jump(14)
        sp.s.jump(0.92)
        sp.y.to(0, 'pop')
        sp.s.to(1, 'pop')
      }
    } else {
      sp.w.to(targetW, 'morph')
      sp.s.jump(1.035)
      sp.s.to(1, 'pop')
    }
  }, [message, !!onUndo])

  const isUndoMsg = message.includes('撤销')

  return (
    <div ref={pill} role="status" className="toast">
      <div ref={inner} className="toast-inner">
        <span className={'toast-dot' + (isUndoMsg ? ' neutral' : '')} aria-hidden="true">
          {isUndoMsg ? <Undo2 size={11} strokeWidth={2.5} /> : <Check size={11} strokeWidth={3} />}
        </span>
        <span className="toast-text" aria-label={message}>
          <span ref={textRef} aria-hidden="true" />
        </span>
        {onUndo && (
          <button aria-label="撤销移动" onClick={onUndo}>
            <Undo2 size={14} />
            撤销
          </button>
        )}
      </div>
    </div>
  )
}

// Position a single animated indicator behind the hovered menu item.
// Uses baked 600Hz spring easing defined on :root (--d-snap / --e-snap).
export function moveMenuPill(container: HTMLElement, target: EventTarget | null) {
  const item = (target as Element | null)?.closest<HTMLElement>('button.menuitem,button.suggestion')
  const pill = container.querySelector<HTMLElement>(':scope > .menu-ink')
  if (!pill) return
  if (!item || item.matches(':disabled') || item.parentElement !== container) {
    pill.style.opacity = '0'
    return
  }
  if (!pill.style.opacity || pill.style.opacity === '0') pill.style.transition = 'none'
  pill.style.setProperty('height', item.offsetHeight + 'px')
  pill.style.transform = 'translate3d(0,' + item.offsetTop + 'px,0)'
  if (pill.style.transition) {
    void pill.offsetHeight
    pill.style.transition = ''
  }
  pill.style.opacity = '1'
}
