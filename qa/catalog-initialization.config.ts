import { defineConfig } from '@playwright/test';
export default defineConfig({
 testDir:'./tests/modules',testMatch:'catalog-initialization.spec.ts',workers:1,timeout:45000,
 use:{baseURL:'http://127.0.0.1:5174',locale:'pt-BR',screenshot:'only-on-failure',trace:'retain-on-failure'},
 webServer:{command:'npm --prefix .. run dev -- --host 127.0.0.1 --port 5174',url:'http://127.0.0.1:5174',reuseExistingServer:!process.env.CI,
 env:{VITE_SUPABASE_URL:'https://example.supabase.co',VITE_SUPABASE_ANON_KEY:'local-test-key',VITE_TURNSTILE_SITE_KEY:'local-test-sitekey'}},
});
