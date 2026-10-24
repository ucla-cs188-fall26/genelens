import {defineConfig} from '@playwright/test';
import inherited from '../../../playwright.config.js';
export default defineConfig({...inherited,testDir:'.',testMatch:'native-http-abort.spec.js',webServer:undefined,workers:1,outputDir:'D:/BioLens-Verification-Archive/audits/v5-selected-native-http-abort-20261024-c/artifacts',reporter:[['list'],['json',{outputFile:'D:/BioLens-Verification-Archive/audits/v5-selected-native-http-abort-20261024-c/report.json'}]],use:{...inherited.use,baseURL:undefined}});
