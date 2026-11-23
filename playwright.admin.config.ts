import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests/admin',
  outputDir: './test-results/admin',
  globalSetup: './tests/admin/setup.ts',
  use: { trace: 'off', video: 'off', screenshot: 'off' },
  projects: [
    { name: 'admin-api', testMatch: 'api.spec.ts' },
    { name: 'admin-chromium', testMatch: 'browser.spec.ts', use: devices['Desktop Chrome'] },
    { name: 'admin-firefox', testMatch: 'browser.spec.ts', use: devices['Desktop Firefox'] },
    { name: 'admin-webkit', testMatch: 'browser.spec.ts', use: devices['Desktop Safari'] },
    { name: 'admin-android', testMatch: 'browser.spec.ts', use: devices['Pixel 7'] },
    { name: 'admin-ios', testMatch: 'browser.spec.ts', use: devices['iPhone 13'] },
  ],
})
