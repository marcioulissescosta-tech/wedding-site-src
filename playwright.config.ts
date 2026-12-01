import { defineConfig, devices } from '@playwright/test'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { resolve, join } from 'node:path'

const baseURL = 'http://127.0.0.1:4173'
const browserProject = { dependencies: ['api'] }
const giftBrowsers = ['rsvp.browser.spec.ts', 'gifts.browser.spec.ts', 'messages.browser.spec.ts', 'gallery.browser.spec.ts', 'content.browser.spec.ts', 'countdown.browser.spec.ts', 'privacy.browser.spec.ts', 'public-shell.browser.spec.ts']
const localRoot = resolve('.wrangler')
mkdirSync(localRoot, { recursive: true })
process.env.RSVP_TEST_STATE ??= mkdtempSync(join(localRoot, 'rsvp-test-'))

export default defineConfig({
  testDir: './tests',
  testIgnore: '**/admin/**',
  globalSetup: './tests/rsvp-setup.ts',
  use: { baseURL },
  webServer: {
    command: 'npm run build -- --mode messages-local --outDir .wrangler/messages-test-dist && npm run preview -- --mode messages-local --outDir .wrangler/messages-test-dist --port 4173 --strictPort',
    url: `${baseURL}/api/health`,
    timeout: 120_000,
  },
  projects: [
    // API tests also open the local SQLite database through a separate emulator process.
    { name: 'api', workers: 1, testMatch: ['health.spec.ts', 'rsvp.api.spec.ts', 'gifts.api.spec.ts', 'messages.api.spec.ts', 'mural.api.spec.ts', 'gallery.api.spec.ts', 'guest-photos.api.spec.ts', 'content.api.spec.ts', 'invite-code.api.spec.ts', 'countdown.api.spec.ts'] },
    {
      name: 'chromium',
      ...browserProject,
      testMatch: ['home.spec.ts', ...giftBrowsers],
      use: { ...devices['Desktop Chrome'] },
    },
    ...(process.env.TEST_EDGE === '1' ? [{ name: 'edge', ...browserProject, testMatch: ['home.spec.ts', ...giftBrowsers],
      use: { ...devices['Desktop Edge'], channel: 'msedge' as const } }] : []),
    {
      name: 'firefox',
      ...browserProject,
      testMatch: ['home.spec.ts', ...giftBrowsers],
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      ...browserProject,
      testMatch: ['home.spec.ts', ...giftBrowsers],
      use: { ...devices['Desktop Safari'] },
    },
    {
      name: 'android',
      ...browserProject,
      testMatch: ['home.mobile.spec.ts', ...giftBrowsers],
      use: { ...devices['Pixel 7'] },
    },
    {
      name: 'ios',
      ...browserProject,
      testMatch: ['home.mobile.spec.ts', ...giftBrowsers],
      use: { ...devices['iPhone 13'] },
    },
  ],
})
