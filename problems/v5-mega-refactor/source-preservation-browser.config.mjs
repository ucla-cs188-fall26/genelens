import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './browser.config.mjs';
export default defineConfig({...base,testDir:fileURLToPath(new URL('../../e2e/',import.meta.url)),testMatch:['v5-owned-reference-main-consumers.spec.js','v5-owned-annotation-mutations.spec.js','v5-tutorial-task-handoffs.spec.js'],webServer:{...base.webServer,cwd:fileURLToPath(new URL('../v5-mega-observation-checkpoint-20261101/',import.meta.url))}});
