import {defineConfig} from '@playwright/test';
import path from 'node:path';
import original from '../../playwright.config.js';
const output=process.env.BIOLENS_TEXTAREA_VIEWPORT_OUTPUT;
if(!output||!path.isAbsolute(output))throw Error('An explicit absolute viewport diagnostic output directory is required');
export default defineConfig({
 ...original,testDir:'.',testMatch:'native-textarea-viewport-probe.spec.js',
 retries:0,workers:1,fullyParallel:false,webServer:undefined,
 use:{...original.use,baseURL:undefined},outputDir:path.join(output,'artifacts'),
 reporter:[['list'],['json',{outputFile:path.join(output,'report.json')}]],
});
