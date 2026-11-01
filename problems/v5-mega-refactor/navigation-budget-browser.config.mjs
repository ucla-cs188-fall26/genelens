import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './browser.config.mjs';
// Original two HTTP cases and original budgets; diagnostics remain off for acceptance.
export default defineConfig({...base,testDir:fileURLToPath(new URL('../../e2e/',import.meta.url)),testMatch:['v5-navigation-http-readiness.spec.js']});
