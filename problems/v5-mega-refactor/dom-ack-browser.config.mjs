import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './browser.config.mjs';
export default defineConfig({...base,testMatch:['transcript-source-arrival.spec.js','zoom-loading.spec.js','transcript-labels.spec.js','transcript-label-inspection.spec.js','transcript-caption-dom.spec.js'],webServer:{...base.webServer,cwd:fileURLToPath(new URL('../v5-mega-dom-ack-checkpoint-20261101/',import.meta.url))}});
