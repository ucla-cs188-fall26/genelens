import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './browser.config.mjs';
export default defineConfig({...base,testMatch:['wide-sequence-signal-continuity.spec.js'],webServer:{...base.webServer,cwd:fileURLToPath(new URL('../v5-mega-remote-signal-checkpoint-20261101/',import.meta.url))}});
