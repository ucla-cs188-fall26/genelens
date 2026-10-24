import {defineConfig} from '@playwright/test';
import inherited from '../../../playwright.config.js';
export default defineConfig({...inherited,testDir:'.',testMatch:'native-http-abort.spec.js',webServer:undefined,workers:1,outputDir:'D:/BioLens-Verification-Archive/audits/v5-selected-native-http-abort-20261024-a/artifacts',reporter:[['list'],['json',{outputFile:'D:/BioLens-Verification-Archive/audits/v5-selected-native-http-abort-20261024-a/report.json'}]],use:{...inherited.use,baseURL:undefined}});
