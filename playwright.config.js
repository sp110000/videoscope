import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  testMatch: ['newsroom.spec.js', 'cors-harness.spec.js', 'explorer.spec.js', 'own-analytics.spec.js', 'oauth.spec.js', 'journey.spec.js', 'migration.spec.js', 'acceptance.spec.js', 'geo.spec.js', 'api-key.spec.js', 'discover.spec.js', 'a11y.spec.js', 'titles.spec.js', 'workspace-actions.spec.js', 'monetization.spec.js', 'geo-audience.spec.js', 'earth.spec.js', 'launch-plan.spec.js', 'insights.spec.js', 'geo-news.spec.js', 'streets.spec.js'],
  use: { baseURL: 'http://127.0.0.1:4173', browserName: 'chromium', serviceWorkers: 'block' },
  webServer: [
    { command: 'python3 -m http.server 4173 --directory docs', port: 4173, reuseExistingServer: !process.env.CI },
    { command: 'node tests/helpers/cors-server.js', port: 4174, reuseExistingServer: !process.env.CI }
  ]
});
