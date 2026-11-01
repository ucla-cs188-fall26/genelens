import {defineConfig} from '@playwright/test';
import base from './recovery-permissions-browser.config.mjs';
export default defineConfig({...base,testMatch:['v5-owned-recovery-center.spec.js']});
