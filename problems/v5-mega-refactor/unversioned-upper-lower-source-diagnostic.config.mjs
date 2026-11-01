import {defineConfig} from '@playwright/test';
import base from './browser.config.mjs';
export default defineConfig({...base,testMatch:['unversioned-upper-lower-source-diagnostic.spec.js'],use:{...base.use,video:{mode:'on',size:{width:1440,height:1000}}}});
