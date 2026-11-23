import { defineConfig, devices } from '@playwright/test'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { resolve, join } from 'node:path'

const baseURL = 'http://127.0.0.1:4173'
const browserProject = { dependencies: ['api'] }
const localRoot = resolve('.wrangler')
mkdirSync(localRoot, { recursive: true })
process.env.RSVP_TEST_STATE ??= mkdtempSync(join(localRoot, 'rsvp-test-'))

export default defineConfig({
  testDir: './tests',
  testIgnore: '**/admin/**',
  globalSetup: './tests/rsvp-setup.ts',
  use: { baseURL },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: `${baseURL}/api/health`,
    timeout: 120_000,
  },
  projects: [
    // API tests also open the local SQLite database through a separate emulator process.
    { name: 'api', workers: 1, testMatch: ['health.spec.ts', 'rsvp.api.spec.ts', 'gifts.api.spec.ts'] },
    {
      name: 'chromium',
      ...browserProject,
      testMatch: ['home.spec.ts', 'rsvp.browser.spec.ts', 'gifts.browser.spec.ts'],
      use: { ...devices['Desktop Chrome'] },
    },
    ...(process.env.TEST_EDGE === '1' ? [{ name: 'edge', ...browserProject, testMatch: ['home.spec.ts', 'rsvp.browser.spec.ts', 'gifts.browser.spec.ts'],
      use: { ...devices['Desktop Edge'], channel: 'msedge' as const } }] : []),
    {
      name: 'firefox',
      ...browserProject,
      testMatch: ['home.spec.ts', 'rsvp.browser.spec.ts', 'gifts.browser.spec.ts'],
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      ...browserProject,
      testMatch: ['home.spec.ts', 'rsvp.browser.spec.ts', 'gifts.browser.spec.ts'],
      use: { ...devices['Desktop Safari'] },
    },
    {
      name: 'android',
      ...browserProject,
      testMatch: ['home.mobile.spec.ts', 'rsvp.browser.spec.ts', 'gifts.browser.spec.ts'],
      use: { ...devices['Pixel 7'] },
    },
    {
      name: 'ios',
      ...browserProject,
      testMatch: ['home.mobile.spec.ts', 'rsvp.browser.spec.ts', 'gifts.browser.spec.ts'],
      use: { ...devices['iPhone 13'] },
    },
  ],
})
