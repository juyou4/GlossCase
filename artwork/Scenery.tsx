import { memo, useId } from 'react'

// A small, seeded woodcut. The terrain and the lake are paths, with no image fetch or animation loop.
function generate(seed: number, pfx: string) {
  let state = seed + 15619
  const rand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  const fixed = (x: number) => Math.round(x * 10) / 10
  const vary = seed % 3
  const sun = 581 + vary * 64
  const half = 400 + vary * 38
  const horizon = 182
  const hills = Array.from({ length: 6 }, (_, i) => {
    const rough = Array.from({ length: 47 }, () => rand() - 0.5)
    const y = (x: number) => {
      const t = x / 20,
        u = Math.floor(t),
        f = t - u
      const bias = (rough[u] || 0) * (1 - f) + (rough[u + 1] || 0) * f
      return fixed(
        91 +
          i * 19 +
          14 * Math.sin(x * 0.013 + i * 3.31) +
          10 * Math.sin(x * 0.028 + i * 1.71) +
          4 * Math.sin(x * 0.056 + i * 5.6) +
          bias * 12 +
          rand() * 4 +
          7 * Math.cos(i + seed) +
          14 * Math.cos((x - half) / 166 + i * 0.33) -
          Math.abs(x - half) * 0.13,
      )
    }
    let path = 'M-1 237'
    for (let x = 0; x <= 922; x += 2) path += 'L' + x + ' ' + y(x)
    return path + 'V237Z'
  })
  const foreground = (right: boolean) => {
    const width = (right ? 330 : 412) + (seed % 4) * 14
    const point = right ? 218 : 211
    const slope = (z: number) => {
      const t = z / width
      const hill =
        (right ? 116 : 96) +
        94 * Math.pow(t, 0.82) +
        10 * Math.sin(z * 0.02 + (right ? 2 : 0)) +
        6 * Math.sin(z * 0.044)
      return Math.min(point - 4, hill) * (1 - t ** 5) + point * t ** 5
    }
    let d = 'M0 268'
    for (let z = 0; z < width; z += 1.4) {
      const y = slope(z)
      const h = (rand() ** 2 * 23 + 4) * (1 - z / width) + rand() * 4 * Math.min(1, (width - z) / 18)
      d += 'L' + fixed(z) + ' ' + fixed(y - h)
    }
    return (
      d +
      'L' +
      width +
      ' ' +
      point +
      ' Q' +
      fixed(width * 0.67) +
      ' ' +
      (point + 7) +
      ' ' +
      fixed(width * 0.52) +
      ' 244 L' +
      fixed(width * 0.4) +
      ' 268Z'
    )
  }
  const pines = (right: boolean) => {
    let d = ''
    function tree(x: number, y: number, h: number) {
      d += 'M' + fixed(x) + ' ' + fixed(y - h)
      for (const side of [1, -1]) {
        const a = []
        for (let i = 1; i <= 15; i++) {
          const r = i / 15,
            w = (0.03 + 0.14 * r) * h * (0.52 + 0.48 * rand()) * side
          const xx = x + w,
            yy = y - h + h * r * 0.92
          a.push('L' + fixed(xx) + ' ' + fixed(yy) + 'l' + fixed(-w * 0.65) + ' ' + fixed(-h * 0.026))
        }
        d += a.join('') + 'L' + fixed(x) + ' ' + y + 'Z M' + fixed(x) + ' ' + fixed(y - h)
      }
    }
    for (let i = 0; i < 83; i++) {
      const x = rand() * (right ? 230 : 252)
      const y = Math.round(246 + x * 0.15 + Math.sin(x * 0.052) * 7)
      tree(x, y, (1 - x / 306) * (35 + rand() ** 2 * (right ? 112 : 126)))
    }
    return d
  }
  const water = Array.from({ length: 180 }, () => {
    const x = rand() * 920,
      y = horizon + rand() * 80
    return 'M' + fixed(x) + ' ' + fixed(y) + 'h' + fixed(3 + rand() * 47)
  }).join('')
  const light = Array.from(
    { length: 52 },
    () => 'M' + fixed(sun + rand() * 55 - 52) + ' ' + fixed(horizon + rand() * 80) + 'h' + fixed(rand() * 68),
  ).join('')
  return {
    hills,
    sun,
    water,
    light,
    l: foreground(false),
    r: foreground(true),
    lp: pines(false),
    rp: pines(true),
    pfx,
  }
}
const colors = [
  [
    '#f8ead1',
    '#e5eee4',
    '#df8753',
    '#d1dccc',
    '#aec8bb',
    '#89ad9e',
    '#648e81',
    '#416f65',
    '#2c5d55',
    '#204e46',
    '#143f38',
  ],
  [
    '#f9e4c9',
    '#f3e8df',
    '#d77648',
    '#e7d0b8',
    '#cebdab',
    '#b4a898',
    '#877f70',
    '#796657',
    '#57483a',
    '#544637',
    '#37352c',
  ],
  [
    '#f5ecd9',
    '#e2ecf4',
    '#eb985a',
    '#c0d5dd',
    '#a2c0cd',
    '#7b9dac',
    '#567e90',
    '#40667c',
    '#325567',
    '#294958',
    '#1d3846',
  ],
]
export const Scenery = memo(function Scenery({ seed }: { seed: number }) {
  const id = 'land' + useId().replace(/:/g, '')
  const { hills, sun, water, light, l, r, lp, rp } = generate(seed, id)
  const c = colors[seed % 3]
  return (
    <svg viewBox="0 0 920 260" className="landscape" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id={id + 'bg'} x2="0" y2="1">
          <stop stopColor={c[1]} />
          <stop offset=".64" stopColor={c[0]} />
          <stop offset="1" stopColor={c[1]} />
        </linearGradient>
        <linearGradient id={id + 'w'} x2="0" y2="1">
          <stop stopColor={c[0]} />
          <stop offset="1" stopColor={c[4]} />
        </linearGradient>
        <linearGradient id={id + 'h'} x2="0" y2="1">
          <stop offset=".25" stopColor="#fffceb" stopOpacity="0" />
          <stop offset=".88" stopColor="#f5edd6" stopOpacity=".48" />
        </linearGradient>
        <filter id={id + 'grain'}>
          <feTurbulence type="fractalNoise" baseFrequency=".68" numOctaves="2" stitchTiles="stitch" />
        </filter>
      </defs>
      <rect width="920" height="260" fill={'url(#' + id + 'bg)'} />
      <circle cx={sun} cy={71} r="40" fill={c[2]} />
      <g opacity=".65" fill="#fff9eb">
        <path d="M70 54Q202 40 264 47T426 53Q305 50 230 55T70 54M510 91Q590 82 682 90T876 86Q760 102 675 94T510 91" />
        <path d="M285 34Q368 30 393 31T521 36L401 35Z" />
      </g>
      {hills.map((d, i) => (
        <path key={i} d={d} fill={c[3 + i]} />
      ))}
      <rect y="28" width="920" height="170" fill={'url(#' + id + 'h)'} />
      <path d="M0 178Q300 188 500 179T920 183V260H0Z" fill={'url(#' + id + 'w)'} />
      <path d={water} stroke={c[6]} strokeWidth="1" opacity=".32" />
      <path d={light} stroke="#ffefd2" strokeWidth="2" opacity=".9" />
      <path d={l} fill={c[8]} />
      <path d={r} transform="translate(920 0) scale(-1 1)" fill={c[9]} />
      <path d="M0 190Q158 201 255 260H0Z M640 260Q816 210 920 186V260Z" fill={c[9]} />
      <path d={lp} fill={c[10]} />
      <path d={rp} transform="translate(920 0) scale(-1 1)" fill={c[10]} />
      <g stroke={c[10]} strokeWidth="2" fill="none" strokeLinecap="round">
        <path d="M321 59q9 0 14 5q3-7 10-9 M365 51q6-1 10 3q4-5 9-5 M347 76q6-1 9 3q2-5 8-6" />
      </g>
      <rect
        width="920"
        height="260"
        opacity=".14"
        filter={'url(#' + id + 'grain)'}
        style={{ mixBlendMode: 'multiply' }}
      />
    </svg>
  )
})
