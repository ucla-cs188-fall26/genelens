import {defineConfig} from '@playwright/test';
import base from './signal-aggregate-browser.config.mjs';
export default defineConfig({...base,testMatch:['remote-signal-aggregate-continuity.spec.js']});
