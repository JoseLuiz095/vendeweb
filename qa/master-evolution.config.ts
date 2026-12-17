import { defineConfig } from '@playwright/test';
import base from './marketing-seo.config';
export default defineConfig({ ...base, testMatch: ['master-evolution.spec.ts'], outputDir: './test-results/master-evolution' });
