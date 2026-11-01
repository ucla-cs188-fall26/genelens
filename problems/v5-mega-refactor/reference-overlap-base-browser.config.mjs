import {defineConfig} from '@playwright/test';
import base from './browser.config.mjs';
export default defineConfig({...base,testMatch:['reference-overlap-base-continuity.spec.js']});
