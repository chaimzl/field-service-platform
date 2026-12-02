import { workspaceRoot } from '@nx/devkit';
import { nxE2EPreset } from '@nx/playwright/preset';
import { defineConfig, devices } from '@playwright/test';

/**
 * The app lives under its prefix. The address ends with "/" so the tests can use relative paths ("login").
 * עברית: האפליקציה נמצאת תחת הקידומת שלה. הכתובת מסתיימת ב-"/" כדי שהבדיקות ישתמשו בנתיבים יחסיים ("login").
 */
const baseURL = process.env['BASE_URL'] || 'http://localhost:4300/technician/';

/**
 * End-to-end tests for technician-pwa. They run in a real browser against the app and the mock server;
 * both are started here unless they are already running.
 *
 * עברית: בדיקות קצה-לקצה של technician-pwa. הן רצות בדפדפן אמיתי מול האפליקציה ושרת הדמה (mock);
 * שניהם מופעלים כאן אם אינם רצים כבר.
 */
export default defineConfig({
  ...nxE2EPreset(import.meta.dirname, { testDir: './src' }),
  use: { baseURL, trace: 'on-first-retry' },
  webServer: [
    {
      command: 'npx nx run mock-api:serve',
      url: 'http://localhost:3000/health',
      reuseExistingServer: true,
      cwd: workspaceRoot,
    },
    {
      command: 'npx nx run technician-pwa:serve-mock',
      url: baseURL,
      reuseExistingServer: true,
      cwd: workspaceRoot,
    },
  ],
  projects: [{ name: 'phone', use: { ...devices['Pixel 7'] } }],
});
