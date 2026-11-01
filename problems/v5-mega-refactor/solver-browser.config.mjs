import {defineConfig} from '@playwright/test';
import base from './help-slot-browser.config.mjs';
export default defineConfig({...base,testMatch:['v5-optimizer-groupc-real-run.spec.js','v5-primer-pcr-real-run.spec.js']});
