import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './browser.config.mjs';
export default defineConfig({...base,testDir:fileURLToPath(new URL('../../e2e/',import.meta.url)),testMatch:['v5-owned-workspace-network-recovery.spec.js','v4-annotation-permissions.spec.js','v5-menu-responsive-role-visual.spec.js'],webServer:{...base.webServer,cwd:fileURLToPath(new URL('../v5-mega-ui-focus-checkpoint-20261101/',import.meta.url))}});
