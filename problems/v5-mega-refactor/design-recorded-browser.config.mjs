import {defineConfig} from '@playwright/test';
import base from './help-slot-browser.config.mjs';
export default defineConfig({...base,testMatch:['v5-design18-recorded-role-results.spec.js']});
