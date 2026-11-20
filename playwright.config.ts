import { defineConfig, devices } from '@playwright/test'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { resolve, join } from 'node:path'

const baseURL = 'http://127.0.0.1:4173'
const localRoot = resolve('.wrangler')
mkdirSync(localRoot, { recursive: true })
process.env.RSVP_TEST_STATE ??= mkdtempSync(join(localRoot, 'rsvp-test-'))

export default defineConfig({
  testDir: './tests',
  globalSetup: './tests/rsvp-setup.ts',
  use: { baseURL },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: `${baseURL}/api/health`,
    timeout: 120_000,
  },
  projects: [
    { name: 'api', testMatch: ['health.spec.ts', 'rsvp.api.spec.ts'] },
    {
      name: 'chromium',
      testMatch: ['home.spec.ts', 'rsvp.browser.spec.ts'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      testMatch: ['home.spec.ts', 'rsvp.browser.spec.ts'],
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      testMatch: ['home.spec.ts', 'rsvp.browser.spec.ts'],
      use: { ...devices['Desktop Safari'] },
    },
    {
      name: 'android',
      testMatch: ['home.mobile.spec.ts', 'rsvp.browser.spec.ts'],
      use: { ...devices['Pixel 7'] },
    },
    {
      name: 'ios',
      testMatch: ['home.mobile.spec.ts', 'rsvp.browser.spec.ts'],
      use: { ...devices['iPhone 13'] },
    },
  ],
})
