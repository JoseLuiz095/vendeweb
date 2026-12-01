import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './tests/fitness-documents', workers: 1, timeout: 45000, reporter: 'list',
  outputDir: './test-results/fitness-documents',
  use: { baseURL: 'http://127.0.0.1:5219', ...devices['Desktop Chrome'], locale: 'pt-BR', screenshot: 'only-on-failure', trace: 'retain-on-failure', launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } },
  webServer: { command: 'npm --prefix .. run dev -- --host 127.0.0.1 --port 5219 --strictPort', url: 'http://127.0.0.1:5219/qa/fitness-documents-harness.html', timeout: 45000, env: { VITE_SUPABASE_URL: 'https://localqa.supabase.co', VITE_SUPABASE_ANON_KEY: 'sb_publishable_local_only_synthetic_qa', VITE_APP_ENV: 'test', VITE_ANALYTICS_ENABLED: 'false' } },
});
