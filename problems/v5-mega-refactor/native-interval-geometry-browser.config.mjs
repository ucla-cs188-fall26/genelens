import {defineConfig} from '@playwright/test';
import base from './browser.config.mjs';
export default defineConfig({...base,testMatch:['native-interval-geometry-continuity.spec.js']});
