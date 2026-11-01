import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './remote-signal-browser.config.mjs';
export default defineConfig({...base,testDir:fileURLToPath(new URL('../../e2e/',import.meta.url)),testMatch:['v5-real-pretrained-completion.spec.js']});
