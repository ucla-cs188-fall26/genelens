import {defineConfig} from '@playwright/test';
import path from 'node:path';
import inherited from '../../../playwright.config.js';
const output=process.env.BIOLENS_BROWSER_EVIDENCE_OUTPUT;
if(!output||!path.isAbsolute(output))throw Error('An explicit absolute browser evidence directory is required.');
export default defineConfig({...inherited,testDir:'.',testMatch:'native-http-abort.spec.js',webServer:undefined,workers:1,outputDir:path.join(output,'artifacts'),reporter:[['list'],['json',{outputFile:path.join(output,'report.json')}]],use:{...inherited.use,baseURL:undefined}});
