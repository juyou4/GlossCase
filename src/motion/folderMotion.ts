// Folder motion and pointer feedback.
// Same bottom hinge and k=140 oscillators. X/Y are percentages of one sheet,
// instead of positions in the 1048px demo. Limit the fan to the grid gutter.
export type Pose = 'closed' | 'peek' | 'open'
const poses = {
  // hinge°, front(x,y,°), middle(x,y,°), rear(x,y,°)
  closed: [15, 0, 0, 0, 0, -2.8, 4, 0, -2.2, -5],
  peek: [45, -0.9, -6, -2.1, 0.5, -6, 8, -0.6, -5, -9],
  open: [55, -1.5, -12, -3.8, 1.5, -8, 11, -1, -8, -12],
}
const gaps = { closed: 0, peek: 55, open: 46 }

export const atRest = (pose: Pose) => ({ p: poses[pose].slice(), v: poses[pose].map(() => 0) })
type State = ReturnType<typeof atRest>

function makeSpring(start: number, speed: number, goal: number, delay: number, damping: number) {
  const w = Math.sqrt(140 - damping * damping)
  const u = start - goal
  const b = (speed + damping * u) / w
  const c = -w * u - damping * b
  return { goal, delay, damping, w, u, b, c, speed }
}

// On reversal keep the measured velocity. The stagger is only for a new lift.
export function transition(origin: State, dest: Pose, now: number) {
  const axes = poses[dest].map((goal, i) => {
    const delay = i && Math.abs(origin.v[i]) < 0.1 ? Math.floor((i - 1) / 3) * gaps[dest] : 0
    return makeSpring(origin.p[i], origin.v[i], goal, delay, i ? 7 : 7.5)
  })
  return { axes, dest, now }
}

export function sample(motion: ReturnType<typeof transition>, now: number) {
  const ms = Math.max(0, now - motion.now) * 1.32
  const p: number[] = [],
    v: number[] = []
  let moving = false
  motion.axes.forEach((s, i) => {
    const t = Math.max(0, ms - s.delay) / 1000
    const e = Math.exp(-s.damping * t)
    const sin = Math.sin(s.w * t),
      cos = Math.cos(s.w * t)
    p[i] = s.goal + e * (s.u * cos + s.b * sin)
    v[i] = e * (s.speed * cos + s.c * sin)
    if (Math.abs(p[i] - s.goal) > 0.035 || Math.abs(v[i]) > 0.45) moving = true
  })
  return moving ? { p, v, moving } : { ...atRest(motion.dest), moving }
}

const live = new WeakMap<HTMLElement, ReturnType<typeof transition>>()

function paint(folder: HTMLElement, values: number[]) {
  const flap = folder.querySelector<HTMLElement>('.folder-flap')
  if (!flap) return
  const angle = Math.max(0, Math.min(1, (values[0] - 15) / 40))
  flap.style.transform = 'rotateX(-' + values[0].toFixed(2) + 'deg)'
  flap.style.setProperty('--edge', (0.14 * angle * angle).toFixed(3))
  flap.style.setProperty('--rim-alpha', (1 - 0.55 * angle ** 4).toFixed(3))
  const pages = folder.querySelectorAll<HTMLElement>('.case-pages > span')
  for (let i = 0; i < pages.length; i++) {
    const k = 1 + 3 * i
    pages[pages.length - 1 - i].style.transform =
      'translate3d(' +
      values[k].toFixed(3) +
      '%,' +
      values[k + 1].toFixed(3) +
      '%,0) rotate(' +
      values[k + 2].toFixed(2) +
      'deg)'
  }
}

// No dormant animation loops or React re-renders for the cards on the shelf.
export function fold(folder: HTMLElement | undefined, pose: Pose) {
  if (!folder?.classList.contains('folder-tile') || folder.dataset.pose === pose) return
  const before = (folder.dataset.pose || 'closed') as Pose
  folder.dataset.pose = pose
  const previous = live.get(folder)
  const now = performance.now()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  if (reduced.matches) {
    live.delete(folder)
    paint(folder, poses.closed)
    return
  }
  const origin = previous ? sample(previous, now) : atRest(before)
  const motion = transition(origin, pose, now)
  live.set(folder, motion)
  function tick(time: number) {
    if (!folder || !folder.isConnected || live.get(folder) !== motion) return
    const next = sample(motion, time)
    paint(folder, reduced.matches ? poses.closed : next.p)
    if (next.moving && !reduced.matches) requestAnimationFrame(tick)
    else live.delete(folder)
  }
  requestAnimationFrame(tick)
}
