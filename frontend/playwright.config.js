import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './e2e', workers: 1, timeout: 180000,
  use: { baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:5173', channel: 'msedge', headless: true,
    trace: 'retain-on-failure', screenshot: 'only-on-failure' },
});
