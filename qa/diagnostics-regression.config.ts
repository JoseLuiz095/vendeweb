import {defineConfig} from '@playwright/test';
import base from './marketing-seo.config';
export default defineConfig({...base, testMatch:['diagnostics-regression.spec.ts'], outputDir:'./test-results/diagnostics-regression'});
