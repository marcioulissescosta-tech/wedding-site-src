import { defineConfig, devices } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4173'

export default defineConfig({
  testDir: './tests',
  use: { baseURL },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: `${baseURL}/api/health`,
    timeout: 120_000,
  },
  projects: [
    { name: 'api', testMatch: 'health.spec.ts' },
    {
      name: 'chromium',
      testMatch: 'home.spec.ts',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      testMatch: 'home.spec.ts',
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      testMatch: 'home.spec.ts',
      use: { ...devices['Desktop Safari'] },
    },
    {
      name: 'android',
      testMatch: 'home.mobile.spec.ts',
      use: { ...devices['Pixel 7'] },
    },
    {
      name: 'ios',
      testMatch: 'home.mobile.spec.ts',
      use: { ...devices['iPhone 13'] },
    },
  ],
})
