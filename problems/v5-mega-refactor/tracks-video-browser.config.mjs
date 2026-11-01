import {defineConfig} from '@playwright/test';
import base from './browser.config.mjs';
export default defineConfig({...base,testMatch:['transcript-source-arrival.spec.js','native-interval-geometry-continuity.spec.js','wide-sequence-signal-continuity.spec.js'],use:{...base.use,video:{mode:'on',size:{width:1440,height:1000}},screenshot:'on'}});
