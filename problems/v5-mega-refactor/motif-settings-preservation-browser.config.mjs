import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './browser.config.mjs';
export default defineConfig({...base,testDir:fileURLToPath(new URL('../../e2e/',import.meta.url)),testMatch:['v5-motif-background-draft.spec.js','v5-motif-threshold-draft.spec.js','v4-motif-import-validation.spec.js','v4-motif-settings-restoration.spec.js','v5-human-default-motif-closed-panel.spec.js'],webServer:{...base.webServer,cwd:fileURLToPath(new URL('../v5-mega-local-notification-checkpoint-20261101/',import.meta.url))}});
