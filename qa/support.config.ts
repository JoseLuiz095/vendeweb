import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
 testDir:'./tests/modules',testMatch:'customer-support.spec.ts',outputDir:'./test-results/customer-support',timeout:45000,workers:1,
 reporter:[['list'],['html',{outputFolder:'playwright-report/customer-support',open:'never'}]],
 use:{...devices['Desktop Chrome'],channel:process.env.PLAYWRIGHT_CHANNEL||(process.env.CI?undefined:'msedge'),baseURL:'http://127.0.0.1:5183',locale:'pt-BR',timezoneId:'America/Sao_Paulo',screenshot:'only-on-failure',trace:'retain-on-failure'},
 webServer:{command:'npm --prefix .. run dev -- --configLoader runner --host 127.0.0.1 --port 5183',url:'http://127.0.0.1:5183',reuseExistingServer:false,timeout:90000,env:{VITE_CUSTOMER_SUPPORT_ENABLED:'true',VITE_TURNSTILE_SITE_KEY:'local-test-sitekey',VITE_PIX_PAYMENT_LINK_ENABLED:'true'}},
});
