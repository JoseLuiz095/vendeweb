import {defineConfig} from '@playwright/test';
import base from './modules.config';
export default defineConfig(base,{testMatch:['functional-evolution.spec.ts','offer-marketing.spec.ts'],use:{channel:undefined},outputDir:'./test-results/functional-evolution'});
