import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './help-placement-browser.config.mjs';
export default defineConfig({...base,webServer:{...base.webServer,cwd:fileURLToPath(new URL('../v5-mega-help-slot-checkpoint-20261101/',import.meta.url))}});
