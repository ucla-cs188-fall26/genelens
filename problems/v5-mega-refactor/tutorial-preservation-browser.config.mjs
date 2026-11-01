import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './shared-evidence-browser.config.mjs';
export default defineConfig({...base,testDir:fileURLToPath(new URL('../../e2e/',import.meta.url)),testMatch:[
 'v5-first-visit-tutorial.spec.js',
 'v5-tutorial-task-handoffs.spec.js',
 'v5-tutorial-resume.spec.js',
 'v5-tutorial-preference-recovery.spec.js',
]});
