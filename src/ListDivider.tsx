import { useLayoutEffect, useRef } from 'react'

const key = 'gc-list-width'

// CSS owns the constraints while resizing the window or toggling the rail.
// Only an explicit drag or keyboard adjustment replaces the preferred width.
export function ListDivider() {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const handle = ref.current!
    const list = handle.parentElement!
    const shell = list.parentElement!
    const style = getComputedStyle(shell)
    const px = (name: string) => parseFloat(style.getPropertyValue(name))
    const min = px('--list-min')
    const cap = px('--list-cap')
    const limit = () =>
      Math.max(
        min,
        Math.min(
          cap,
          Math.round(
            shell.clientWidth - px('padding-right') - list.getBoundingClientRect().left - px('--reader-min'),
          ),
        ),
      )
    const apply = (v: number) => {
      if (v) shell.style.setProperty('--preferred-list', v + 'px')
      else shell.style.removeProperty('--preferred-list')
    }
    const stored = Number(localStorage.getItem(key))
    let preferred = Number.isInteger(stored) && stored >= min && stored <= cap ? stored : 0
    apply(preferred)
    function save(value: number) {
      preferred = value
      apply(value)
      if (value) localStorage.setItem(key, String(value))
      else localStorage.removeItem(key)
    }
    const measure = () => {
      if (!list.offsetWidth || list.classList.contains('no-items')) return
      handle.setAttribute('aria-valuemin', String(min))
      handle.setAttribute('aria-valuemax', String(limit()))
      handle.setAttribute('aria-valuenow', String(list.offsetWidth))
      handle.setAttribute('aria-valuetext', '清单宽度 ' + list.offsetWidth + ' 像素')
    }
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    observer.observe(handle)
    const rail = shell.querySelector('.side')
    if (rail) observer.observe(rail)
    observer.observe(shell)
    measure()

    let drag: { id: number; x: number; start: number; max: number; width: number } | undefined
    const clamp = (value: number, max: number) => Math.min(max, Math.max(min, Math.round(value)))
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return
      drag.width = clamp(drag.start + e.clientX - drag.x, drag.max)
      apply(drag.width)
    }
    function finish(commit: boolean) {
      if (!drag) return
      const { id, start, width } = drag
      drag = undefined
      if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id)
      shell.classList.remove('resizing-list')
      if (commit && width !== start) save(width)
      else apply(preferred)
    }
    const cancel = () => finish(false)
    const controller = new AbortController()
    const { signal } = controller
    handle.addEventListener(
      'pointerdown',
      (e) => {
        if (drag || e.button !== 0 || !e.isPrimary) return
        // In WebKit the moving divider can expose selectable text under the
        // pointer. A native text drag would steal the next resize gesture.
        e.preventDefault()
        handle.focus({ preventScroll: true })
        handle.setPointerCapture(e.pointerId)
        shell.classList.add('resizing-list')
        const start = list.offsetWidth
        drag = { id: e.pointerId, x: e.clientX, start, max: limit(), width: start }
      },
      { signal },
    )
    handle.addEventListener('pointermove', move, { signal })
    handle.addEventListener(
      'pointerup',
      (e) => {
        if (drag?.id !== e.pointerId) return
        move(e)
        finish(true)
      },
      { signal },
    )
    for (const event of ['pointercancel', 'lostpointercapture'])
      handle.addEventListener(event, cancel, { signal })
    window.addEventListener('blur', cancel, { signal })
    window.addEventListener('resize', cancel, { signal })
    handle.addEventListener('dblclick', () => save(0), { signal })
    handle.addEventListener(
      'keydown',
      (e) => {
        if (drag) {
          if (e.key !== 'Escape') return
          cancel()
        } else {
          const step = e.shiftKey ? 4 : 16
          if (e.key === 'Enter') save(0)
          else if (e.key === 'Home') save(min)
          else if (e.key === 'End') save(limit())
          else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
            save(clamp(list.offsetWidth + (e.key === 'ArrowLeft' ? -step : step), limit()))
          else return
        }
        e.preventDefault()
        e.stopPropagation()
      },
      { signal },
    )
    return () => {
      controller.abort()
      observer.disconnect()
      cancel()
    }
  }, [])
  return (
    <div
      ref={ref}
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label="调整清单宽度"
      aria-controls="article-list"
      aria-description="左右方向键调整宽度，按回车或双击恢复自动宽度"
      title="拖动调整清单宽度，双击恢复"
      className="list-divider"
    />
  )
}
