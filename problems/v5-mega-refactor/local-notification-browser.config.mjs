import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './shared-evidence-browser.config.mjs';
export default defineConfig({...base,testMatch:[...base.testMatch,'generated-coverage-continuity.spec.js'],webServer:{...base.webServer,cwd:fileURLToPath(new URL('../v5-mega-local-notification-checkpoint-20261101/',import.meta.url))}});
