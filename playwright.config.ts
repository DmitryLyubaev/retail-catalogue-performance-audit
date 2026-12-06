import { defineConfig, devices } from '@playwright/test';

// Expects built API and web (npm run test:e2e builds both first).
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  workers: 1,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: 'http://127.0.0.1:4445', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node apps/api/dist/main.js',
      url: 'http://127.0.0.1:3445/api/health',
      reuseExistingServer: false,
      env: { PORT: '3445' },
    },
    {
      command: 'npm run preview:web',
      url: 'http://127.0.0.1:4445/',
      reuseExistingServer: false,
    },
  ],
});
