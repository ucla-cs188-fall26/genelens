import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './signal-observation-final-browser.config.mjs';
export default defineConfig({...base,testDir:fileURLToPath(new URL('../../e2e/',import.meta.url)),testMatch:['v4-structure-observation-archive.spec.js']});
