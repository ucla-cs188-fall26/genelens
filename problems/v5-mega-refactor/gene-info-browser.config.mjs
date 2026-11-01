import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './dom-ack-browser.config.mjs';
export default defineConfig({...base,testMatch:[...base.testMatch,'gene-preset-labels.spec.js'],webServer:{...base.webServer,cwd:fileURLToPath(new URL('../v5-mega-gene-info-checkpoint-20261101/',import.meta.url))}});
