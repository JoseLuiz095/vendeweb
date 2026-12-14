import { defineConfig, devices } from '@playwright/test';
import modules from './modules.config';

const baseURL = process.env.QA_QUALITY_URL;

export default defineConfig({
  ...modules,
  testMatch: 'quality-visual.spec.ts',
  snapshotDir: './quality/references',
  snapshotPathTemplate: '{snapshotDir}/{arg}{ext}',
  outputDir: './test-results/quality-visual',
  reporter: [['list'], ['html', { outputFolder: 'playwright-report/quality', open: 'never' }]],
  use: {
    ...modules.use,
    ...devices['Desktop Chrome'],
    channel: undefined,
    baseURL: baseURL || 'http://127.0.0.1:4188',
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  },
  webServer: baseURL ? undefined : {
    command: 'npm --prefix .. run preview -- --host 127.0.0.1 --port 4188 --strictPort',
    url: 'http://127.0.0.1:4188',
    timeout: 60_000,
  },
});
