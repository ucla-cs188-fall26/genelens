import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './browser.config.mjs';
export default defineConfig({...base,testMatch:['wide-sequence-source-diagnostic.spec.js'],webServer:{...base.webServer,cwd:fileURLToPath(new URL(process.env.BIOLENS_WIDE_LIFECYCLE_DIAGNOSTIC==='1'?'../v5-mega-wide-lifecycle-diagnostic-checkpoint-20261101/':'../v5-mega-shared-evidence-checkpoint-20261101/',import.meta.url))}});
