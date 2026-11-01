import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './browser.config.mjs';
export default defineConfig({...base,testMatch:['transcript-source-arrival.spec.js'],webServer:{...base.webServer,cwd:fileURLToPath(new URL('../v5-mega-handover-checkpoint-20261101/',import.meta.url))}});
