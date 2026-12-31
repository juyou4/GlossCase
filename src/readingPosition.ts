// Follow the paragraph crossing the top edge. Pixels and whole-document
// percentages both drift when line breaks change in a long article.
function landmark(viewport: HTMLElement, article: HTMLElement) {
  const top = viewport.getBoundingClientRect().top
  if (viewport.scrollTop <= 0 || article.getBoundingClientRect().top > top) return
  if (viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 1)
    return () => {
      viewport.scrollTop = viewport.scrollHeight
    }

  // This runs on scroll. Bound the number of layout reads even for a book.
  const blocks = article.children
  let lo = 0,
    hi = blocks.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (blocks[mid].getBoundingClientRect().bottom <= top) lo = mid + 1
    else hi = mid
  }
  const block = blocks[lo]
  if (!block) return
  const box = block.getBoundingClientRect()
  const offset = top - box.top
  return () => {
    if (!block.isConnected) return
    const now = block.getBoundingClientRect()
    const within = offset < 0 ? offset : (offset * now.height) / Math.max(1, box.height)
    viewport.scrollTop += now.top - viewport.getBoundingClientRect().top + within
  }
}

export function trackReaderLayout(
  viewport: HTMLElement,
  article: HTMLElement | null,
  paintMeter: () => void,
  clearOverlays: () => void,
) {
  let width = viewport.clientWidth
  let lastTop = viewport.scrollTop
  let restore = article ? landmark(viewport, article) : undefined
  const remember = () => {
    // A resize can clamp scrollTop before the observer fires. Do not treat it
    // or the correction below as a different place picked by the reader.
    if (!article || width !== viewport.clientWidth || viewport.scrollTop === lastTop) return
    lastTop = viewport.scrollTop
    restore = landmark(viewport, article)
  }
  const observer = new ResizeObserver(() => {
    if (viewport.clientWidth !== width) {
      width = viewport.clientWidth
      restore?.()
      lastTop = viewport.scrollTop
      clearOverlays()
    }
    paintMeter()
  })
  if (article) viewport.addEventListener('scroll', remember, { passive: true })
  observer.observe(viewport)
  if (viewport.firstElementChild) observer.observe(viewport.firstElementChild)
  paintMeter()
  return () => {
    observer.disconnect()
    viewport.removeEventListener('scroll', remember)
  }
}
