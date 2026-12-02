import { workspaceRoot } from '@nx/devkit';
import { nxE2EPreset } from '@nx/playwright/preset';
import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env['BASE_URL'] || 'http://localhost:4200';

/**
 * End-to-end tests for dispatcher-web. They run in a real browser against the app and the mock server;
 * both are started here unless they are already running.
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
      command: 'npx nx run dispatcher-web:serve',
      url: baseURL,
      reuseExistingServer: true,
      cwd: workspaceRoot,
    },
  ],
  projects: [{ name: 'desktop', use: { ...devices['Desktop Chrome'] } }],
});
