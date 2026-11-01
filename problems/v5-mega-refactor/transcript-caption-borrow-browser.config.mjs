import {defineConfig} from '@playwright/test';
import path from 'node:path';
const output=process.env.BIOLENS_BROWSER_EVIDENCE_OUTPUT;
if(!output||!path.isAbsolute(output))throw Error('Absolute isolated evidence directory required.');
export default defineConfig({testDir:'.',testMatch:['transcript-caption-borrow-continuity.spec.js','transcript-caption-dom.spec.js'],workers:1,timeout:30000,outputDir:path.join(output,'artifacts'),reporter:[['list'],['json',{outputFile:path.join(output,'report.json')}]],use:{viewport:{width:900,height:600},trace:'off',screenshot:'only-on-failure'}});
