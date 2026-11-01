import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './browser.config.mjs';
export default defineConfig({...base,testDir:fileURLToPath(new URL('../../e2e/',import.meta.url)),testMatch:['v5-held-browse-wheel.spec.js','v5-reference-tiny-zoom-colors.spec.js','v5-graphical-selection-gesture.spec.js']});
