import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './signal-observation-browser.config.mjs';
export default defineConfig({...base,webServer:{...base.webServer,cwd:fileURLToPath(new URL('../v5-mega-signal-observation-final-checkpoint-20261101/',import.meta.url))}});
