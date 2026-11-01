import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './browser.config.mjs';
export default defineConfig({...base,testDir:fileURLToPath(new URL('../../e2e/',import.meta.url)),testMatch:['v5-human-default-motif-closed-panel.spec.js','v5-automatic-motif-resume.spec.js','v5-menu14-selection-data-arrival.spec.js','v5-menu14-inspector-dropdown.spec.js','v5-closed-panel-browse.spec.js']});
