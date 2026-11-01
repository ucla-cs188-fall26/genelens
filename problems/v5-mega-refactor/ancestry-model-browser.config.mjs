import {defineConfig} from '@playwright/test';
import base from './help-slot-browser.config.mjs';
export default defineConfig({...base,testMatch:['v5-ancestry-likelihood-real-run.spec.js']});
