import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './browser.config.mjs';
export default defineConfig({...base,testDir:fileURLToPath(new URL('../../e2e/',import.meta.url)),testMatch:['v4-viewer-tool-permissions.spec.js','v5-menu14-modal-during-save.spec.js'],webServer:{...base.webServer,cwd:fileURLToPath(new URL('../v5-mega-gene-info-checkpoint-20261101/',import.meta.url))}});
