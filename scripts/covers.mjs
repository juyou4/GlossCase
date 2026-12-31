// Render the original SVG compositions once during artwork changes.
// Browsing a 50-item page never has to rebuild their thousands of tree segments.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { chromium } from '@playwright/test'
import ts from 'typescript'
const file = 'artwork/Scenery.tsx'
mkdirSync('.build', { recursive: true })
mkdirSync('public/covers', { recursive: true })
const result = ts.transpileModule(readFileSync(file, 'utf-8'), {
  fileName: file,
  compilerOptions: {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    jsx: ts.JsxEmit.ReactJSX,
  },
})
writeFileSync('.build/Scenery.mjs', result.outputText)
const { Scenery } = await import('../.build/Scenery.mjs')
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser = await chromium.launch({
  executablePath: process.env.GLOSSCASE_CHROMIUM || (existsSync(chrome) ? chrome : undefined),
})
try {
  const page = await browser.newPage()
  for (const seed of [0, 1, 2]) {
    const svg = renderToStaticMarkup(createElement(Scenery, { seed })).replace(
      '<svg ',
      '<svg xmlns="http://www.w3.org/2000/svg" width="1656" height="468" ',
    )
    const result = await page.evaluate(async (markup) => {
      const img = new Image()
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup)
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0)
      return canvas.toDataURL('image/webp', 0.93)
    }, svg)
    if (!result.startsWith('data:image/webp;')) throw Error('No WebP encoder')
    writeFileSync('public/covers/lake-' + seed + '.webp', Buffer.from(result.split(',')[1], 'base64'))
  }
} finally {
  await browser.close()
}
