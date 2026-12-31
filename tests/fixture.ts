import { test as base, expect } from '@playwright/test'
import { createInterface } from 'node:readline'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
export { expect }

// Exercise the production web bundle against an actual isolated Rust + SQLite process.
// Only native file pickers and external launches are replaced. No HTTP access to saved data.
export const test = base.extend<{
  nativeLog: { saved: any[]; opened: string[]; errors: string[]; database: string }
}>({
  nativeLog: [
    async ({ page }, use) => {
      mkdirSync('.build', { recursive: true })
      const env = { ...process.env, GLOSSCASE_DATA_DIR: mkdtempSync(resolve('.build/e2e-db-')) }
      const exe = resolve('target/release/glosscase-cli' + (process.platform === 'win32' ? '.exe' : ''))
      const child = spawn(exe, ['rpc'], { env, windowsHide: true, stdio: 'pipe' })
      const pending: Array<(result: any) => void> = []
      const lines = createInterface({ input: child.stdout })
      lines.on('line', (line) => pending.shift()?.(JSON.parse(line)))
      const state = {
        database: resolve(env.GLOSSCASE_DATA_DIR, 'glosscase.sqlite3'),
        saved: [] as any[],
        opened: [] as string[],
        errors: [] as string[],
      }
      page.on('pageerror', (e) => state.errors.push(e.message))
      page.on('console', (m) => {
        if (m.type() === 'error') state.errors.push(m.text())
      })
      await page.exposeFunction('glossTest', async (cmd: string, args: any) => {
        if (cmd === 'save_text') {
          state.saved.push(args)
          return true
        }
        if (cmd === 'open_article') {
          state.opened.push(args.url)
          return
        }
        if (cmd !== 'library') throw Error(cmd)
        const response: any = await new Promise((resolve) => {
          pending.push(resolve)
          child.stdin.write(JSON.stringify(args) + '\n')
        })
        if (response.error) throw Error(response.error)
        return response.data
      })
      await page.addInitScript(() => {
        const mode = new URL(location.href).searchParams.get('test-frame')
        const mock = (window as any).glossTest
        if (mode)
          Object.defineProperty(navigator, 'platform', {
            value: mode === 'mac' ? 'MacIntel' : 'Win32',
            configurable: true,
          })
        ;(window as any).__TAURI_INTERNALS__ = {
          metadata: mode ? { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } } : undefined,
          invoke: (cmd: string, args: unknown) =>
            cmd === 'plugin:window|is_maximized' ? Promise.resolve(false) : mock(cmd, args),
        }
      })
      // Set up each page in the automatic fixture itself. An imported module's
      // beforeEach only registers with the first spec loaded in a worker.
      try {
        await page.goto('/', { waitUntil: 'domcontentloaded' })
        await expect(page.locator('h1')).toContainText('Symphony')
        await use(state)
      } finally {
        child.stdin.end()
        await new Promise<void>((res) => {
          if (child.exitCode !== null) res()
          else child.once('exit', () => res())
        })
      }
      expect(state.errors).toEqual([])
    },
    { auto: true },
  ],
})
