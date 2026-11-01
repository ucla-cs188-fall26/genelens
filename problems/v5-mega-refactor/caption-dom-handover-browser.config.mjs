import {defineConfig} from '@playwright/test';
import base from './partial-version-browser.config.mjs';
export default defineConfig({...base,testMatch:['transcript-caption-dom-handover.spec.js','transcript-caption-dom.spec.js']});
