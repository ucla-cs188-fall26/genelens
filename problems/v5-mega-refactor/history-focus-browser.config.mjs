import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './browser.config.mjs';
const snapshot=process.env.BIOLENS_HISTORY_FOCUS_REPAIRED==='1'?'../v5-mega-ui-focus-checkpoint-20261101/':'../v5-mega-observation-checkpoint-20261101/';
export default defineConfig({...base,testMatch:['history-keyboard-focus.spec.js'],webServer:{...base.webServer,cwd:fileURLToPath(new URL(snapshot,import.meta.url))}});
