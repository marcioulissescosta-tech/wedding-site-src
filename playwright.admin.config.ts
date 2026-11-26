import { defineConfig, devices } from '@playwright/test'

const browserTests = ['browser.spec.ts', 'navigation.browser.spec.ts', 'gifts.browser.spec.ts', 'messages.browser.spec.ts', 'gallery.browser.spec.ts', 'content.browser.spec.ts']
const browserProject = { testMatch: browserTests, dependencies: ['admin-api'] }

export default defineConfig({
  testDir: './tests/admin',
  outputDir: './test-results/admin',
  globalSetup: './tests/admin/setup.ts',
  use: { trace: 'off', video: 'off', screenshot: 'off' },
  projects: [
    // API tests open the persisted emulator separately for assertions and fault injection.
    { name: 'admin-api', workers: 1, testMatch: ['api.spec.ts', 'gifts.api.spec.ts', 'messages.api.spec.ts', 'gallery.api.spec.ts', 'content.api.spec.ts'] },
    { name: 'admin-chromium', ...browserProject, use: devices['Desktop Chrome'] },
    ...(process.env.TEST_EDGE === '1' ? [{ name: 'admin-edge', ...browserProject,
      use: { ...devices['Desktop Edge'], channel: 'msedge' as const } }] : []),
    { name: 'admin-firefox', ...browserProject, use: devices['Desktop Firefox'] },
    { name: 'admin-webkit', ...browserProject, use: devices['Desktop Safari'] },
    { name: 'admin-android', ...browserProject, use: devices['Pixel 7'] },
    { name: 'admin-ios', ...browserProject, use: devices['iPhone 13'] },
  ],
})
