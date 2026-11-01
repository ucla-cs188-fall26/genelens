import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './gene-info-browser.config.mjs';
// Preserve the original fourteen cases and add the genuine aggregate RED.
export default defineConfig({...base,testMatch:[...base.testMatch,'signal-aggregate-continuity.spec.js'],webServer:{...base.webServer,cwd:fileURLToPath(new URL('../v5-mega-signal-observation-checkpoint-20261101/',import.meta.url))}});
