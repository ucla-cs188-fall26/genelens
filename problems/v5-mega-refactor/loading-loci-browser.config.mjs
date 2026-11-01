import {defineConfig} from '@playwright/test';
import base from './dom-ack-navigation-budget-browser.config.mjs';
export default defineConfig({...base,testMatch:['v5-owned-reference-loading-loci.spec.js']});
