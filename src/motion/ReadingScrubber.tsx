import { useEffect, useRef, useState, type RefObject } from 'react'
import { REDUCED } from './spring.js'

// Conversation Scrubber.
// Minimalist right-edge article outline & annotation scrubber with continuous Gaussian wave,
// smooth gliding dot + connector line, and viewport-clamped floating preview card.
type Anchor = {
  el: HTMLElement
  kind: 'heading' | 'note'
  title: string
  snippet: string
}

const BASE_W = 11
const ACTIVE_W = 28
const NEIGHBOR_EXTRA = 7
const SIGMA = 0.92
const FOCAL_SIGMA = 0.44

export function ReadingScrubber({
  scrollRef,
  articleRef,
  dep,
}: {
  scrollRef: RefObject<HTMLDivElement | null>
  articleRef: RefObject<HTMLElement | null>
  dep: string
}) {
  const [anchors, setAnchors] = useState<Anchor[]>([])
  const stageRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const dotRef = useRef<HTMLSpanElement>(null)
  const lineRef = useRef<HTMLSpanElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const cardInnerRef = useRef<HTMLDivElement>(null)
  const badgeRef = useRef<HTMLSpanElement>(null)
  const titleRef = useRef<HTMLDivElement>(null)
  const snippetRef = useRef<HTMLParagraphElement>(null)
  const barsRef = useRef<(HTMLSpanElement | null)[]>([])
  const rowsRef = useRef<(HTMLButtonElement | null)[]>([])

  // Collect headings (h2) and highlighted notes (mark) from the rendered article.
  useEffect(() => {
    const art = articleRef.current
    if (!art) {
      setAnchors([])
      return
    }
    const found: Anchor[] = []
    art.querySelectorAll<HTMLElement>('h2, mark').forEach((el) => {
      const text = (el.textContent || '').trim()
      if (!text) return
      if (el.tagName === 'H2') {
        const nextP = el.nextElementSibling
        const snippet = nextP && nextP.tagName === 'P' ? (nextP.textContent || '').trim().slice(0, 84) : ''
        found.push({ el, kind: 'heading', title: text, snippet })
      } else {
        const parentText = (el.parentElement?.textContent || '').trim().slice(0, 84)
        found.push({ el, kind: 'note', title: text.slice(0, 46), snippet: parentText })
      }
    })
    // Only show when an article has meaningful structure (>= 2 landmarks) and <= 28 items.
    setAnchors(found.length >= 2 ? found.slice(0, 28) : [])
  }, [articleRef, dep])

  useEffect(() => {
    const n = anchors.length
    const stage = stageRef.current
    const track = trackRef.current
    const scroller = scrollRef.current
    const dot = dotRef.current
    const line = lineRef.current
    const card = cardRef.current
    if (!n || !stage || !track || !scroller || !dot || !line || !card) return

    let activeIdx = 0
    let hoveredIdx: number | null = null
    let pointerFloat: number | null = null
    let smoothFloat: number | null = null
    let raf = 0
    let last = 0
    let cardY = 0
    let cardReady = false
    let dragging = false

    const widths = new Float32Array(n).fill(BASE_W)
    const targetW = new Float32Array(n).fill(BASE_W)
    const scalesY = new Float32Array(n).fill(1)
    const targetSY = new Float32Array(n).fill(1)
    const emph = new Float32Array(n)
    const targetEmph = new Float32Array(n)

    let centers: number[] = []
    let stageH = 260
    let cardH = 88

    function measure() {
      if (!stage) return
      const sr = stage.getBoundingClientRect()
      stageH = sr.height || 260
      cardH = card?.offsetHeight || 88
      centers = rowsRef.current.slice(0, n).map((row) => {
        if (!row) return 0
        const r = row.getBoundingClientRect()
        return r.top - sr.top + r.height / 2
      })
    }

    function updateActiveFromScroll() {
      const top = scroller!.getBoundingClientRect().top + 96
      let current = 0
      for (let i = 0; i < n; i++) {
        if (anchors[i].el.getBoundingClientRect().top <= top) current = i
      }
      if (current !== activeIdx) {
        activeIdx = current
        for (let i = 0; i < n; i++) {
          rowsRef.current[i]?.classList.toggle('current', i === activeIdx)
        }
        ensureLoop()
      }
    }

    function showCard(idx: number, prev: number | null) {
      const item = anchors[idx]
      if (!item || !badgeRef.current || !titleRef.current || !snippetRef.current || !cardInnerRef.current)
        return
      if (prev !== null && prev !== idx && !REDUCED) {
        const dir = idx > prev ? 3 : -3
        const inner = cardInnerRef.current
        inner.style.transition = 'none'
        inner.style.opacity = '0.5'
        inner.style.transform = 'translate3d(0,' + dir + 'px,0)'
        requestAnimationFrame(() => {
          inner.style.transition = 'opacity 110ms ease, transform 140ms cubic-bezier(0.22, 1, 0.36, 1)'
          inner.style.opacity = '1'
          inner.style.transform = 'none'
        })
      }
      badgeRef.current.textContent =
        item.kind === 'note' ? '批注' : '#' + String(idx + 1).padStart(2, '0')
      badgeRef.current.dataset.kind = item.kind
      titleRef.current.textContent = item.title
      snippetRef.current.textContent = item.snippet
      snippetRef.current.hidden = !item.snippet
      cardH = card!.offsetHeight || 88
    }

    function computeTargets(f: number | null) {
      const twoSig = 2 * SIGMA * SIGMA
      const twoFoc = 2 * FOCAL_SIGMA * FOCAL_SIGMA
      for (let i = 0; i < n; i++) {
        if (f === null) {
          targetSY[i] = 1
          targetW[i] = i === activeIdx ? 16 : BASE_W
          targetEmph[i] = i === activeIdx ? 0.55 : 0
          continue
        }
        const dist = Math.abs(i - f)
        const env = Math.exp(-(dist * dist) / twoSig)
        const foc = Math.exp(-(dist * dist) / twoFoc)
        const wave = dist <= 2.6 ? env * NEIGHBOR_EXTRA : 0
        const peak = foc * (ACTIVE_W - BASE_W - NEIGHBOR_EXTRA)
        targetW[i] = BASE_W + wave + peak
        targetSY[i] = 1 + foc * 0.38
        targetEmph[i] = Math.min(1, env * 0.35 + foc * 0.65)
      }
    }

    function rowY(f: number) {
      if (!centers.length) return 0
      const c = Math.max(0, Math.min(centers.length - 1, f))
      const lo = Math.floor(c)
      const hi = Math.min(centers.length - 1, lo + 1)
      return centers[lo] + (centers[hi] - centers[lo]) * (c - lo)
    }

    function paintInstant() {
      computeTargets(null)
      for (let i = 0; i < n; i++) {
        widths[i] = targetW[i]
        scalesY[i] = targetSY[i]
        emph[i] = targetEmph[i]
        const bar = barsRef.current[i]
        if (!bar) continue
        bar.style.transform = 'scaleX(' + (widths[i] / BASE_W).toFixed(3) + ') scaleY(1)'
        bar.style.opacity = (0.34 + emph[i] * 0.66).toFixed(3)
        bar.dataset.active = i === activeIdx ? '1' : ''
      }
    }

    function ensureLoop() {
      if (REDUCED) {
        computeTargets(pointerFloat)
        for (let i = 0; i < n; i++) {
          widths[i] = targetW[i]
          scalesY[i] = targetSY[i]
          emph[i] = targetEmph[i]
          const bar = barsRef.current[i]
          if (!bar) continue
          bar.style.transform =
            'scaleX(' + (widths[i] / BASE_W).toFixed(3) + ') scaleY(' + scalesY[i].toFixed(3) + ')'
          bar.style.opacity = (0.34 + emph[i] * 0.66).toFixed(3)
          bar.dataset.active = hoveredIdx === i || (hoveredIdx === null && i === activeIdx) ? '1' : ''
        }
        if (pointerFloat !== null && centers.length) {
          const y = rowY(pointerFloat)
          const clamped = Math.max(6, Math.min(stageH - cardH - 6, y - cardH / 2))
          card!.style.transform = 'translate3d(0,' + clamped.toFixed(1) + 'px,0)'
          dot!.style.transform = 'translate3d(0,' + (y - 2.5).toFixed(1) + 'px,0)'
          line!.style.transform = 'translate3d(0,' + (y - 0.75).toFixed(1) + 'px,0)'
        }
        return
      }
      if (raf) return
      last = performance.now()
      raf = requestAnimationFrame(tick)
    }

    function tick(now: number) {
      raf = 0
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
      last = now
      const pAlpha = 1 - Math.exp(-32 * dt)
      const bAlpha = 1 - Math.exp(-26 * dt)
      const cAlpha = 1 - Math.exp(-22 * dt)
      let more = false

      if (pointerFloat !== null) {
        if (smoothFloat === null) smoothFloat = pointerFloat
        else {
          const diff = pointerFloat - smoothFloat
          if (Math.abs(diff) > 0.002) {
            smoothFloat += diff * pAlpha
            more = true
          } else smoothFloat = pointerFloat
        }
        computeTargets(smoothFloat)
      } else {
        smoothFloat = null
        computeTargets(null)
      }

      for (let i = 0; i < n; i++) {
        const dw = targetW[i] - widths[i]
        if (Math.abs(dw) > 0.05) {
          widths[i] += dw * bAlpha
          more = true
        } else widths[i] = targetW[i]

        const ds = targetSY[i] - scalesY[i]
        if (Math.abs(ds) > 0.005) {
          scalesY[i] += ds * bAlpha
          more = true
        } else scalesY[i] = targetSY[i]

        const de = targetEmph[i] - emph[i]
        if (Math.abs(de) > 0.008) {
          emph[i] += de * bAlpha
          more = true
        } else emph[i] = targetEmph[i]

        const bar = barsRef.current[i]
        if (!bar) continue
        bar.style.transform =
          'scaleX(' + (widths[i] / BASE_W).toFixed(3) + ') scaleY(' + scalesY[i].toFixed(3) + ')'
        bar.style.opacity = (0.34 + emph[i] * 0.66).toFixed(3)
        bar.dataset.active =
          (hoveredIdx === i && pointerFloat !== null) || (pointerFloat === null && i === activeIdx)
            ? '1'
            : ''
      }

      if (smoothFloat !== null && centers.length) {
        const y = rowY(smoothFloat)
        const targetCardY = Math.max(6, Math.min(stageH - cardH - 6, y - cardH / 2))
        if (!cardReady) {
          cardY = targetCardY
          cardReady = true
        } else {
          const dy = targetCardY - cardY
          if (Math.abs(dy) > 0.15) {
            cardY += dy * cAlpha
            more = true
          } else cardY = targetCardY
        }
        card!.style.transform = 'translate3d(0,' + cardY.toFixed(2) + 'px,0)'
        dot!.style.transform = 'translate3d(0,' + (y - 2.5).toFixed(2) + 'px,0)'
        line!.style.transform = 'translate3d(0,' + (y - 0.75).toFixed(2) + 'px,0)'
      }

      if (more) raf = requestAnimationFrame(tick)
    }

    function jumpTo(idx: number) {
      const target = anchors[idx]?.el
      if (!target || !scroller) return
      activeIdx = idx
      target.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' })
      target.classList.remove('scrubber-hit')
      void target.offsetWidth
      target.classList.add('scrubber-hit')
      window.setTimeout(() => target.classList.remove('scrubber-hit'), 1100)
      ensureLoop()
    }

    function handlePointer(clientY: number) {
      if (!centers.length) measure()
      const first = rowsRef.current[0]?.getBoundingClientRect()
      const lastRow = rowsRef.current[n - 1]?.getBoundingClientRect()
      if (!first || !lastRow) return
      const span = Math.max(1, lastRow.bottom - first.top)
      const ratio = Math.max(0, Math.min(1, (clientY - first.top) / span))
      pointerFloat = ratio * (n - 1)
      const next = Math.round(pointerFloat)
      const prev = hoveredIdx
      if (next !== hoveredIdx) {
        hoveredIdx = next
        showCard(next, prev)
      }
      card!.classList.add('visible')
      dot!.classList.add('visible')
      line!.classList.add('visible')
      ensureLoop()
    }

    const onMove = (e: PointerEvent) => {
      handlePointer(e.clientY)
      if (dragging && hoveredIdx !== null) jumpTo(hoveredIdx)
    }
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      dragging = true
      track.setPointerCapture(e.pointerId)
      handlePointer(e.clientY)
      if (hoveredIdx !== null) jumpTo(hoveredIdx)
    }
    const onUp = (e: PointerEvent) => {
      dragging = false
      if (track.hasPointerCapture(e.pointerId)) track.releasePointerCapture(e.pointerId)
    }
    const onLeave = () => {
      if (dragging) return
      pointerFloat = null
      hoveredIdx = null
      cardReady = false
      card.classList.remove('visible')
      dot.classList.remove('visible')
      line.classList.remove('visible')
      ensureLoop()
    }

    measure()
    updateActiveFromScroll()
    paintInstant()
    const ro = new ResizeObserver(measure)
    ro.observe(stage)
    scroller.addEventListener('scroll', updateActiveFromScroll, { passive: true })
    track.addEventListener('pointermove', onMove)
    track.addEventListener('pointerdown', onDown)
    track.addEventListener('pointerup', onUp)
    track.addEventListener('pointercancel', onUp)
    track.addEventListener('pointerleave', onLeave)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      scroller.removeEventListener('scroll', updateActiveFromScroll)
      track.removeEventListener('pointermove', onMove)
      track.removeEventListener('pointerdown', onDown)
      track.removeEventListener('pointerup', onUp)
      track.removeEventListener('pointercancel', onUp)
      track.removeEventListener('pointerleave', onLeave)
    }
  }, [anchors, scrollRef])

  if (anchors.length < 2) return null

  return (
    <aside className="reading-scrubber" ref={stageRef} aria-label="章节与批注目录">
      <div className="scrubber-card" ref={cardRef} aria-hidden="true">
        <div className="scrubber-card-inner" ref={cardInnerRef}>
          <span className="scrubber-badge" ref={badgeRef} />
          <div className="scrubber-title" ref={titleRef} />
          <p className="scrubber-snippet" ref={snippetRef} />
        </div>
      </div>
      <span className="scrubber-line" ref={lineRef} aria-hidden="true" />
      <span className="scrubber-dot" ref={dotRef} aria-hidden="true" />
      <div className="scrubber-track" ref={trackRef}>
        {anchors.map((a, i) => (
          <button
            key={i}
            type="button"
            className={'scrubber-row' + (a.kind === 'note' ? ' is-note' : '')}
            ref={(el) => {
              rowsRef.current[i] = el
            }}
            aria-label={(a.kind === 'note' ? '跳转到批注 ' : '跳转到章节 ') + a.title}
            onClick={() => {
              a.el.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' })
            }}
          >
            <span
              className="scrubber-bar"
              ref={(el) => {
                barsRef.current[i] = el
              }}
            />
          </button>
        ))}
      </div>
    </aside>
  )
}
