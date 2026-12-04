import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  testMatch: ['production-rss.spec.js', 'production-update.spec.js'],
  use: { baseURL: 'https://videoscope.historiasclinicas.net', browserName: 'chromium', serviceWorkers: 'allow' },
  retries: 1,
  timeout: 45_000
});
