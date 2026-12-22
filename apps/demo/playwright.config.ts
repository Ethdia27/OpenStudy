import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
/** GitHub Pages serves the demo from a folder, so the tests do too. */
const BASE = '/OpenStudy/';

export default defineConfig({
  testDir: './test',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}${BASE}`,
    screenshot: 'only-on-failure',
    // Dates are written as they are in the assertions, wherever the tests run.
    locale: 'en-GB',
    timezoneId: 'Europe/London',
    // Without the fade between pages, contrast is measured on the finished page.
    contextOptions: { reducedMotion: 'reduce' },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // The files that would be deployed, not the development server.
    command: `vite build && vite preview --port ${PORT} --strictPort --base ${BASE}`,
    port: PORT,
  },
});
