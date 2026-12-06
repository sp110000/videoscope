import { defineConfig } from '@playwright/test';

// The heaviest WebGL tests (detailed relief and 3D terrain, drawn by software in the tests).
const HEAVY_GL = /relieve detallado \(MapLibre\)|relieve detallado sobre el mapa de calles|terreno en 3D \(MapLibre\)/;

export default defineConfig({
  testDir: './tests/browser',
  testMatch: ['newsroom.spec.js', 'cors-harness.spec.js', 'explorer.spec.js', 'own-analytics.spec.js', 'oauth.spec.js', 'journey.spec.js', 'migration.spec.js', 'acceptance.spec.js', 'geo.spec.js', 'api-key.spec.js', 'discover.spec.js', 'a11y.spec.js', 'titles.spec.js', 'workspace-actions.spec.js', 'monetization.spec.js', 'geo-audience.spec.js', 'earth.spec.js', 'launch-plan.spec.js', 'insights.spec.js', 'geo-news.spec.js', 'streets.spec.js', 'globe-gl.spec.js'],
  use: { baseURL: 'http://127.0.0.1:4173', browserName: 'chromium', serviceWorkers: 'block' },
  projects: [
    // Every spec with the classic (canvas) engine of the Globe and the Map 2D chosen.
    // (Except the heaviest WebGL tests, which run last and alone: see «webgl-pesado».)
    { name: 'clasico', grepInvert: HEAVY_GL, use: { storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:4173', localStorage: [{ name: 'videoscope:globe-engine', value: 'classic' }] }] } } },
    // The specs that go through the Globe, the Map 2D and «Calles» again with the default engine, «Automático», which is
    // MapLibre in this Chromium: both engines must pass them.
    { name: 'maplibre', testMatch: ['geo.spec.js', 'earth.spec.js', 'geo-audience.spec.js', 'geo-news.spec.js', 'streets.spec.js', 'a11y.spec.js', 'acceptance.spec.js', 'own-analytics.spec.js'] },
    // The detailed relief and the 3D terrain, drawn by software WebGL, load the CPU so much that they and the tests
    // running next to them time out on the CI's two cores: they run after all the others, one after another.
    { name: 'webgl-pesado', testMatch: ['globe-gl.spec.js'], grep: HEAVY_GL, dependencies: ['clasico', 'maplibre'] }
  ],
  webServer: [
    { command: 'python3 -m http.server 4173 --directory docs', port: 4173, reuseExistingServer: !process.env.CI },
    { command: 'node tests/helpers/cors-server.js', port: 4174, reuseExistingServer: !process.env.CI }
  ]
});
