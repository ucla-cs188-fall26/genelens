import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './wide-sequence-signal-browser.config.mjs';
export default defineConfig({...base,testMatch:['generated-coverage-continuity.spec.js'],webServer:{...base.webServer,cwd:fileURLToPath(new URL('../v5-mega-generated-coverage-checkpoint-20261101/',import.meta.url))}});
