import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './browser.config.mjs';
export default defineConfig({...base,testMatch:['transcript-label-inspection.spec.js'],webServer:{...base.webServer,cwd:fileURLToPath(new URL(process.env.BIOLENS_MEGA_CAPTION_CHECKPOINT==='1'?'../v5-mega-caption-checkpoint-20261101/':'../v5-mega-checkpoint-20261101/',import.meta.url))}});
