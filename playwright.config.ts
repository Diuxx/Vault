import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  use: {
    baseURL: 'http://localhost:4180',
    launchOptions: { executablePath: process.env['CHROMIUM_PATH'] || undefined },
  },
  // Les tests visent le build de production : lancer « npm run build » avant.
  webServer: { command: 'node scripts/preview.js', port: 4180, reuseExistingServer: false },
});
