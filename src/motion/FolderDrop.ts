import { useLayoutEffect, useRef } from 'react'
import { fold } from './folderMotion'
import { REDUCED } from './spring.js'

type Drag = {
  pointer: number
  from: HTMLButtonElement
  startX: number
  startY: number
  x: number
  y: number
  card?: HTMLDivElement
  hint?: HTMLDivElement
  over?: HTMLElement
  midpoint?: number
  shelf?: boolean
  launch?: HTMLElement
  hoverTimer?: number
  frame?: number
  speed?: number
  lastFrame?: number
}

const translate = (x: number, y: number) => 'translate3d(' + (x - 16) + 'px,' + (y - 16) + 'px,0)'
export const dropSelector = '[data-folder], .nav-item[data-view="queue"]'
const isQueue = (target?: HTMLElement) => target?.dataset.view === 'queue'
const alreadyThere = (s: Drag, target?: HTMLElement) =>
  isQueue(target) ? s.from.dataset.queued === 'true' : !!target && s.from.dataset.home === target.dataset.folder

// Adapted from 18 / 15 桌面叠卡拖拽入夹. During a gesture the source keeps
// pointer capture. The mark's centre is always the pointer, including when the
// pointer crosses into a target. Only the label, pocket and release animate.
export function useFolderDrop(
  move: (id: number, target: { folder: string } | { queued: true }) => void,
  showShelf: (open: boolean) => void,
) {
  const handlers = useRef({ move, showShelf })
  handlers.current = { move, showShelf }

  useLayoutEffect(() => {
    let state: Drag | undefined
    let suppressClick = false
    let closing = 0
    const hit = (x: number, y: number) => document.elementFromPoint(x, y)
    function start(e: PointerEvent) {
      if (e.button !== 0 || !e.isPrimary || state) return
      suppressClick = false
      const from = (e.target as Element).closest<HTMLButtonElement>('.row-button[data-movable]')
      if (!from || !document.querySelector(dropSelector) || document.querySelector('[aria-modal=true]')) return
      state = { pointer: e.pointerId, from, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY }
    }

    function lift(s: Drag) {
      suppressClick = true
      s.from.setPointerCapture(s.pointer)
      s.from.classList.add('drag-source')
      document.documentElement.classList.add('moving-file')
      const card = document.createElement('div')
      card.className = 'drag-card'
      card.setAttribute('aria-hidden', 'true')
      const mark = s.from.querySelector('.brand')?.cloneNode(true)
      const title = document.createElement('span')
      title.className = 'drag-title'
      title.textContent = s.from.getAttribute('aria-label') || ''
      const paper = document.createElement('span')
      paper.className = 'drag-paper'
      if (mark) paper.appendChild(mark)
      card.append(title, paper)
      const hint = document.createElement('div')
      hint.className = 'drag-guide'
      hint.setAttribute('role', 'status')
      hint.append(document.createElement('strong'))
      for (const key of ['空格', 'Esc']) {
        const kbd = document.createElement('kbd')
        kbd.textContent = key
        hint.append(kbd, document.createElement('span'))
      }
      hint.lastChild!.textContent = '取消'
      s.card = card
      s.hint = hint
      describe(s)
      document.body.append(card, hint)
    }

    function describe(s: Drag) {
      const destination = s.over?.dataset.folder
      const hint = s.hint!
      hint.firstChild!.textContent = isQueue(s.over)
        ? alreadyThere(s, s.over)
          ? '已在待读清单'
          : '松开加入待读清单'
        : destination
          ? (alreadyThere(s, s.over) ? '已在「' : '松开移入「') + destination + '」'
          : s.from.dataset.queued === 'true'
            ? '拖到文件夹上'
            : '拖到待读清单或文件夹上'
      hint.children[2].textContent = s.shelf ? '收起总览' : '展开全部'
    }

    function target(s: Drag, next?: HTMLElement) {
      if (next === s.over) return
      fold(s.over, 'closed')
      s.over?.classList.remove('folder-over', 'folder-same', 'near-icon')
      s.over = next
      if (next?.classList.contains('folder-row')) {
        const bounds = next.getBoundingClientRect()
        s.midpoint = bounds.left + bounds.width / 2 + 7
      } else s.midpoint = undefined
      const same = alreadyThere(s, next)
      if (!same) fold(next, 'open')
      next?.classList.add(same ? 'folder-same' : 'folder-over')
      s.card!.classList.toggle('over', !!next)
      s.card!.classList.toggle('same', same)
      describe(s)
    }

    function clearLaunch(s: Drag) {
      clearTimeout(s.hoverTimer)
      s.launch?.classList.remove('shelf-armed')
      s.launch = undefined
    }

    function toggle(s: Drag) {
      clearLaunch(s)
      s.shelf = !s.shelf
      clearTimeout(closing)
      handlers.current.showShelf(!!s.shelf)
      describe(s)
      // The overlay is rendered by React. Re-test under a stationary pointer.
      requestAnimationFrame(() => {
        if (state === s) track(s)
      })
    }

    function scrollEdge(s: Drag, el: Element | null) {
      const box = el?.closest('.side nav, .folder-scroll')
      let speed = 0
      if (box && box.scrollHeight > box.clientHeight) {
        const r = box.getBoundingClientRect()
        const top = s.y - r.top,
          bottom = r.bottom - s.y
        const margin = 36
        if (top < margin && box.scrollTop > 0) speed = -(1 - top / margin)
        else if (bottom < margin && box.scrollTop + box.clientHeight < box.scrollHeight - 1)
          speed = 1 - bottom / margin
      }
      s.speed = speed
      if (!box || !speed || s.frame) return
      s.frame = requestAnimationFrame((time) => {
        s.frame = undefined
        if (state !== s || !s.speed) return
        const elapsed = Math.min(34, time - (s.lastFrame ?? time - 16))
        s.lastFrame = time
        const offset = box.scrollTop
        box.scrollTop += Math.sign(s.speed) * Math.max(1, Math.abs(s.speed) * elapsed * 0.65)
        if (box.scrollTop !== offset) track(s)
      })
    }

    function track(s: Drag) {
      const el = hit(s.x, s.y)
      target(s, el?.closest<HTMLElement>(dropSelector) || undefined)
      // Keep the destination name readable on the opposite side of the mark.
      if (s.midpoint !== undefined) s.over?.classList.toggle('near-icon', s.x < s.midpoint)
      const launch = s.shelf ? undefined : el?.closest<HTMLElement>('[data-show-shelf]') || undefined
      if (launch !== s.launch) {
        clearLaunch(s)
        if (launch) {
          s.launch = launch
          launch.classList.add('shelf-armed')
          s.hoverTimer = window.setTimeout(() => {
            if (state === s) toggle(s)
          }, 280)
        }
      }
      scrollEdge(s, el)
    }

    function drag(e: PointerEvent) {
      const s = state
      if (!s || e.pointerId !== s.pointer) return
      if (!s.from.isConnected || !(e.buttons & 1)) return cancel()
      s.x = e.clientX
      s.y = e.clientY
      if (!s.card) {
        const dx = Math.abs(s.x - s.startX),
          dy = Math.abs(s.y - s.startY)
        if (e.pointerType === 'touch' && dy > dx && dy > 6) return cancel()
        if (Math.hypot(dx, dy) < (e.pointerType === 'touch' ? 9 : 4)) return
        lift(s)
      }
      if (e.cancelable) e.preventDefault()
      track(s)
      s.card!.style.transform = translate(s.x, s.y)
    }

    function finish(to?: HTMLElement) {
      const s = state
      state = undefined
      if (!s?.card) return
      clearLaunch(s)
      if (s.frame) cancelAnimationFrame(s.frame)
      if (s.from.hasPointerCapture(s.pointer)) s.from.releasePointerCapture(s.pointer)
      document.documentElement.classList.remove('moving-file')
      s.from.classList.remove('drag-source')
      s.hint?.remove()
      fold(s.over, 'closed')
      s.over?.classList.remove('folder-over', 'folder-same', 'near-icon')
      const card = s.card
      const valid = (isQueue(to) || !!to?.dataset.folder) && !alreadyThere(s, to) && s.from.isConnected
      const dest = valid ? to?.querySelector(isQueue(to) ? '.motion-icon' : '.folder-icon, .pocket') : s.from
      if (!REDUCED && dest?.isConnected) {
        const r = dest.getBoundingClientRect()
        const x = valid ? r.left + r.width / 2 : s.startX
        const y = valid ? r.top + r.height / 2 : s.startY
        card.classList.add('releasing')
        const fly = card.animate(
          [
            { transform: card.style.transform, opacity: 1 },
            { transform: translate(x, y) + (valid ? ' scale(.15)' : ' scale(.85)'), opacity: 0 },
          ],
          { duration: valid ? 165 : 190, easing: 'cubic-bezier(.26,.72,.16,1)' },
        )
        fly.onfinish = fly.oncancel = () => card.remove()
        if (valid && dest.classList.contains('folder-icon'))
          dest.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.11)' }, { transform: 'scale(1)' }], {
            duration: 260,
            easing: 'ease-out',
          })
      } else card.remove()
      if (s.shelf) {
        const close = () => handlers.current.showShelf(false)
        if (valid && !REDUCED) closing = window.setTimeout(close, 140)
        else close()
      }
      if (valid)
        handlers.current.move(
          Number(s.from.dataset.movable),
          isQueue(to) ? { queued: true } : { folder: to!.dataset.folder! },
        )
    }
    function release(e: PointerEvent) {
      if (e.pointerId !== state?.pointer) return
      finish(
        state.card ? (hit(e.clientX, e.clientY)?.closest<HTMLElement>(dropSelector) ?? undefined) : undefined,
      )
    }
    function cancel() {
      finish()
    }
    function interrupted(e: PointerEvent) {
      if (e.pointerId === state?.pointer) cancel()
    }
    function scroll() {
      if (state?.card) track(state)
    }
    function keys(e: KeyboardEvent) {
      if (!state?.card) return
      if (e.key === 'Escape' || e.code === 'Space') {
        e.preventDefault()
        e.stopPropagation()
        if (e.key === 'Escape') cancel()
        else if (!e.repeat) toggle(state)
      }
    }
    function click(e: MouseEvent) {
      if (suppressClick && e.detail) {
        suppressClick = false
        e.preventDefault()
        e.stopPropagation()
      }
    }
    const listeners = new AbortController()
    const signal = listeners.signal
    document.addEventListener('pointerdown', start, { capture: true, signal })
    document.addEventListener('pointermove', drag, { signal })
    document.addEventListener('pointerup', release, { signal })
    document.addEventListener('pointercancel', interrupted, { signal })
    document.addEventListener('lostpointercapture', interrupted, { signal })
    document.addEventListener('keydown', keys, { capture: true, signal })
    document.addEventListener('click', click, { capture: true, signal })
    document.addEventListener('scroll', scroll, { capture: true, signal })
    window.addEventListener('blur', cancel, { signal })
    return () => {
      listeners.abort()
      cancel()
      clearTimeout(closing)
    }
  }, [])
}
