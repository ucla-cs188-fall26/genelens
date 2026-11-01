import {defineConfig} from '@playwright/test';
import base from './browser.config.mjs';
export default defineConfig({...base,testMatch:['zoom-loading.spec.js','preset-signal-continuity.spec.js','wide-sequence-signal-continuity.spec.js','reference-overlap-base-continuity.spec.js']});
