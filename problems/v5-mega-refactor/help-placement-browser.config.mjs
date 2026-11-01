import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './source-preservation-browser.config.mjs';
export default defineConfig({...base,testMatch:['v5-owned-reference-main-consumers.spec.js'],webServer:{...base.webServer,cwd:fileURLToPath(new URL('../v5-mega-ui-focus-checkpoint-20261101/',import.meta.url))}});
