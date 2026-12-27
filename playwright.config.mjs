import { defineConfig, devices } from '@playwright/test'

const browser = (name, device) => ({
  name,
  testIgnore: 'server.spec.mjs',
  use: { ...devices[device], viewport: { width: 900, height: 520 }, deviceScaleFactor: 1 },
})

// Chromium refracts what's really behind the glass. Safari and Firefox can't, and refract a copy of it
export default defineConfig({
  testDir: 'test',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // Most of a test is waiting for the glass to settle
  workers: process.env.CI ? 4 : '80%',
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'never' }]],
  projects: [
    { name: 'server', testMatch: 'server.spec.mjs' },
    browser('chromium', 'Desktop Chrome'),
    browser('webkit', 'Desktop Safari'),
    browser('firefox', 'Desktop Firefox'),
  ],
})
