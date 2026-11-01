import {defineConfig} from '@playwright/test';
import base from './dom-ack-browser.config.mjs';
export default defineConfig({...base,testMatch:['gene-preset-labels.spec.js']});
