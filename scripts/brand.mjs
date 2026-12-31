// Wrap the supplied artwork in the desktop icon viewport without redrawing it.
// Use Tauri's own icon compiler for all raster sizes and platform containers.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = resolve(root, '.build', 'brand')
const artwork = readFileSync(join(root, 'artwork', 'GlossCase.png'))
const tauri = join(root, 'node_modules', '@tauri-apps', 'cli', 'tauri.js')
mkdirSync(output, { recursive: true })

function compile(kind, viewport) {
  const path = join(output, kind + '.svg')
  // The original 1254px presentation has a grey surround. The white tile
  // itself runs from x=151 to 1102, y=146 to 1113. Respect its rounded edge.
  const origin = [627, 630].map((c) => c - viewport / 2).join(' ')
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1024" height="1024" viewBox="' +
      origin +
      ' ' +
      viewport +
      ' ' +
      viewport +
      '">',
    '<defs><clipPath id="tile"><rect x="153" y="148" width="947" height="963" rx="254" ry="256"/></clipPath></defs>',
    '<image clip-path="url(#tile)" x="0" y="0" width="1254" height="1254" xlink:href="data:image/png;base64,' +
      artwork.toString('base64') +
      '"/>',
    '</svg>',
  ].join('')
  writeFileSync(path, svg)
  const dir = join(output, kind)
  execFileSync(process.execPath, [tauri, 'icon', path, '-o', dir], { cwd: root, windowsHide: true })
  if (readFileSync(join(dir, 'icon.png')).length < 10000) throw new Error('Missing embedded artwork')
  return dir
}

const windows = compile('desktop', 1010)
const mac = compile('mac', 1200)
const icons = join(root, 'src-tauri', 'icons')
if (!process.argv.includes('--preview')) {
  for (const file of ['32x32.png', '64x64.png', '128x128.png', '128x128@2x.png', 'icon.png', 'icon.ico']) {
    cpSync(join(windows, file), join(icons, file))
  }
  cpSync(join(mac, 'icon.icns'), join(icons, 'icon.icns'))
  cpSync(join(windows, '128x128.png'), join(root, 'public', 'mark.png'))
}
