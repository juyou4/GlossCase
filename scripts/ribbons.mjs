// Procedural line envelopes and paper grain. Only the bundled WebPs are needed at runtime.
import { chromium } from '@playwright/test'
import { existsSync, writeFileSync, mkdirSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser = await chromium.launch({
  executablePath: process.env.GLOSSCASE_CHROMIUM || (existsSync(chrome) ? chrome : undefined),
})
mkdirSync('public/covers', { recursive: true })
try {
  const page = await browser.newPage()
  for (let id = 0; id < 5; id++) {
    const result = await page.evaluate((id) => {
      const W = 1800,
        H = 496
      const c = document.createElement('canvas')
      c.width = W
      c.height = H
      const ctx = c.getContext('2d', { alpha: false })
      const palettes = [
        [
          '#EFF6FF',
          '#C3D7FF',
          '#EEE9FF',
          '#CAD4FF',
          '#092DC9',
          '#3362F6',
          '#625AFB',
          '#6672FF',
          '#6FAAFF',
          '#DFD8FF',
          '#F3F6FF',
        ],
        [
          '#FFF6E7',
          '#FFDAC3',
          '#FFD2CA',
          '#FEE9D8',
          '#972919',
          '#DC4626',
          '#F67039',
          '#F28E68',
          '#FFB76E',
          '#FFE9CF',
          '#FFF8E7',
        ],
        [
          '#EAF9FF',
          '#A3DDD9',
          '#D7F6D9',
          '#AAF1E0',
          '#004979',
          '#087E8E',
          '#168A96',
          '#18ACAC',
          '#54D4B8',
          '#DBFED2',
          '#F0FEFC',
        ],
        [
          '#FEF4FF',
          '#E4D0FF',
          '#FFDED8',
          '#F4D8F0',
          '#4515A9',
          '#8449E7',
          '#C570E2',
          '#F781B7',
          '#FFAF9D',
          '#FBDFFE',
          '#FDF3FF',
        ],
        [
          '#EEF3FF',
          '#CED8E8',
          '#D0EDFF',
          '#C1D9FA',
          '#162453',
          '#254095',
          '#287DB8',
          '#5F87DA',
          '#7DD9FB',
          '#CEF0FF',
          '#F3F6FF',
        ],
      ]
      const palette = palettes[id]
      let seed = 801 + id
      const rand = () => {
        seed = (seed * 16807) % 2147483647
        return seed / 2147483647
      }
      const grad = ctx.createLinearGradient(W * 0.08, 0, W * 0.94, H * 0.64)
      grad.addColorStop(0, palette[1])
      grad.addColorStop(0.26, palette[0])
      grad.addColorStop(0.68, palette[2])
      grad.addColorStop(1, palette[3])
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, W, H)
      function glow(x, y, r, color) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r)
        g.addColorStop(0, color + 'e4')
        g.addColorStop(1, color + '00')
        ctx.fillStyle = g
        ctx.fillRect(0, 0, W, H)
      }
      glow(W * 0.72, H * 0.05, 640, palette[0])
      glow(W * 0.08, H, 480, palette[8])
      glow(W * 0.97, 90, 520, palette[9])
      const mix = (x, y, t) => x + (y - x) * t
      function curve(shape, t) {
        ctx.beginPath()
        const p = shape[0].map((v, i) => mix(v, shape[1][i], t))
        ctx.moveTo(p[0], p[1])
        for (let i = 2; i < p.length; i += 6) ctx.bezierCurveTo(...p.slice(i, i + 6))
      }
      const main = [
        [
          -150, 310, 180, -90, 382, 40, 655, 279, 1090, 677, 1210, -248, 1610, 123, 1731, 215, 1779, 346, 2010,
          310,
        ],
        [
          -150, 433, 178, 780, 324, -44, 701, 135, 1165, 360, 1218, 586, 1564, 338, 1700, 260, 1740, 104, 2010,
          96,
        ],
      ]
      const counter = [
        [
          -150, 264, 150, 44, 339, 65, 577, 343, 992, 839, 1254, -334, 1590, 149, 1703, 312, 1840, 306, 2010,
          34,
        ],
        [
          -150, 143, 270, 442, 509, -213, 886, 168, 1220, 502, 1254, 187, 1432, 190, 1510, 194, 1759, 486, 2010,
          90,
        ],
      ]
      const volume = [
        [-150, 379, 246, 749, 503, -46, 894, 191, 1228, 394, 1352, 692, 1970, 10],
        [-100, 456, 303, 412, 446, 102, 746, 343, 1249, 753, 1495, -49, 1935, 393],
      ]
      const linework = [
        [
          -120, 490, 128, 265, 246, 34, 511, 149, 915, 332, 1001, 559, 1434, 147, 1672, -78, 1841, 123, 1950,
          312,
        ],
        [
          -120, 366, 357, 703, 426, -120, 775, 104, 1123, 323, 1325, 108, 1500, 179, 1651, 243, 1844, 589, 1950,
          248,
        ],
      ]
      function layer(shape, colors, lines, width, opacity, swap = false) {
        const line = ctx.createLinearGradient(0, 0, W, H * 0.02)
        for (const [n, idx] of colors) line.addColorStop(n, palette[idx])
        ctx.strokeStyle = line
        for (let i = 0; i < lines; i++) {
          const t = i / (lines - 1)
          const a = Math.sin(Math.PI * t)
          curve(shape, swap ? 1 - t : t)
          ctx.lineWidth = width * (0.54 + 0.65 * a)
          ctx.globalAlpha = opacity * (0.56 + 0.44 * a)
          ctx.stroke()
        }
      }
      if (id % 2) {
        ctx.translate(W, 0)
        ctx.scale(-1, 1)
      }
      if (id === 2 || id === 4) {
        ctx.translate(0, H)
        ctx.scale(1, -1)
      }
      const detail = [
        [0, 8],
        [0.19, 6],
        [0.35, 8],
        [0.55, 5],
        [0.7, 8],
        [0.85, 6],
        [1, 8],
      ]
      const core = [
        [0, 5],
        [0.12, 4],
        [0.22, 7],
        [0.34, 5],
        [0.49, 4],
        [0.61, 6],
        [0.74, 5],
        [0.87, 7],
        [1, 5],
      ]
      layer(counter, detail, 55, 1.15, 0.42)
      layer(volume, detail, 76, 2.5, 0.36)
      layer(main, core, 94, 2.4, 0.82)
      layer(
        main,
        [
          [0, 9],
          [0.2, 8],
          [0.35, 9],
          [0.43, 8],
          [0.62, 10],
          [0.79, 8],
          [1, 10],
        ],
        62,
        1.0,
        0.75,
        true,
      )
      layer(linework, detail, 37, 1.4, 0.56)
      ctx.globalAlpha = 1
      ctx.resetTransform()
      const img = ctx.getImageData(0, 0, W, H)
      for (let i = 0; i < img.data.length; i += 4) {
        const noise = (rand() + rand() - 1) * 13
        for (let channel = 0; channel < 3; channel++) img.data[i + channel] += noise
      }
      ctx.putImageData(img, 0, 0)
      return c.toDataURL('image/webp', 0.87)
    }, id)
    writeFileSync('public/covers/score-' + id + '.webp', Buffer.from(result.split(',')[1], 'base64'))
  }
} finally {
  await browser.close()
}
