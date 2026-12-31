import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
const useWebKit = process.env.GLOSSCASE_BROWSER === 'webkit'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './tests',
  testMatch: '*.spec.ts',
  workers: 1,
  timeout: 45000,
  reporter: [['list']],
  outputDir: '.build/e2e-results',
  use: {
    browserName: useWebKit ? 'webkit' : 'chromium',
    baseURL: 'http://127.0.0.1:1428',
    viewport: { width: 1370, height: 872 },
    locale: 'zh-CN',
    launchOptions: useWebKit
      ? {}
      : { executablePath: process.env.GLOSSCASE_CHROMIUM || (existsSync(chrome) ? chrome : undefined) },
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js preview --port 1428 --strictPort --host 127.0.0.1',
    url: 'http://127.0.0.1:1428',
    reuseExistingServer: false,
  },
})
