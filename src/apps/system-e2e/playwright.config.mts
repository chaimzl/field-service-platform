import { workspaceRoot } from '@nx/devkit';
import { nxE2EPreset } from '@nx/playwright/preset';
import { defineConfig, devices } from '@playwright/test';

const BACKEND = 'https://localhost:5180';
const AGENT = 'https://localhost:5190';

/**
 * End-to-end tests of the whole system: a real browser, the real Backend and the real Agent, each
 * on its own database file (`server/.data/*-e2e.mdf`) and its own port, so the development servers
 * and their data are not touched. Nothing here is the mock.
 * The two servers are started here unless they are already running; the first start builds the
 * server and both client apps, because the Backend serves the built apps.
 * The servers use the development certificate, which a browser on another machine may not trust,
 * so certificate errors are ignored.
 *
 * עברית: בדיקות קצה-לקצה של המערכת כולה: דפדפן אמיתי, ה-Backend האמיתי וה-Agent האמיתי, כל אחד
 * על קובץ מסד משלו (server/.data/*-e2e.mdf) ועל פורט משלו, כך ששרתי הפיתוח והנתונים שלהם לא נפגעים.
 * שום דבר כאן אינו שרת הדמה (mock).
 * שני השרתים מופעלים כאן אם אינם רצים כבר; ההפעלה הראשונה בונה את השרת ואת שתי אפליקציות הלקוח,
 * כי ה-Backend מגיש את האפליקציות הבנויות.
 * השרתים משתמשים בתעודת הפיתוח, שדפדפן במחשב אחר עשוי לא לסמוך עליה, ולכן שגיאות תעודה לא נבדקות.
 */
export default defineConfig({
  ...nxE2EPreset(import.meta.dirname, { testDir: './src' }),
  use: { baseURL: `${BACKEND}/dispatcher/`, ignoreHTTPSErrors: true, trace: 'on-first-retry' },
  webServer: [
    {
      command: 'npx nx run server:serve-e2e',
      url: `${BACKEND}/health`,
      ignoreHTTPSErrors: true,
      reuseExistingServer: true,
      timeout: 300_000,
      cwd: workspaceRoot,
    },
    {
      command: 'npx nx run server:serve-agent-e2e',
      url: `${AGENT}/health`,
      ignoreHTTPSErrors: true,
      reuseExistingServer: true,
      timeout: 300_000,
      cwd: workspaceRoot,
    },
  ],
  projects: [{ name: 'desktop', use: { ...devices['Desktop Chrome'] } }],
});
