import { defineConfig } from '@playwright/test';

// Ports of their own, so the tests never touch a dev server already running.
const [WEB, API] = [5183, 8797];

export default defineConfig({
  testDir: './e2e',
  testMatch: '*.e2e.ts',
  timeout: 30_000,
  reporter: 'list',
  forbidOnly: Boolean(process.env.CI),
  // CHROME_CHANNEL=chrome runs the Chrome already installed in place of Playwright's own.
  use: { baseURL: `http://localhost:${WEB}`, trace: 'retain-on-failure', channel: process.env.CHROME_CHANNEL },
  webServer: [
    { command: 'node server/index.ts', port: API, env: { PORT: String(API) } },
    { command: `npx vite --port ${WEB} --strictPort`, port: WEB,
      env: { BANK_API: `http://localhost:${API}`, VITE_TENSORPASS_SITE_KEY: 'tpk_testKeyOfTheDemoBank0000' } },
  ],
});
