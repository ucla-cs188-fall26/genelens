import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './real-pretrained-preservation-browser.config.mjs';
export default defineConfig({...base,webServer:{...base.webServer,cwd:fileURLToPath(new URL('../v5-mega-overview-signal-checkpoint-20261101/',import.meta.url))}});
