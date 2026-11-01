import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './remote-signal-browser.config.mjs';
export default defineConfig({...base,testMatch:[...base.testMatch,'wide-sequence-signal-continuity.spec.js'],webServer:{...base.webServer,cwd:fileURLToPath(new URL('../v5-mega-overview-signal-checkpoint-20261101/',import.meta.url))}});
