import {defineConfig} from '@playwright/test';
import base from './wide-sequence-signal-browser.config.mjs';
export default defineConfig({...base,testMatch:['generated-coverage-continuity.spec.js']});
