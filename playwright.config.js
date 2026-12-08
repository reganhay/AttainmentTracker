import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30000,
  reporter: [['list']],
  use: { ...devices['Desktop Chrome'], trace: 'off' },
});
