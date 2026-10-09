import {defineConfig} from '@playwright/test';
import path from 'node:path';
if(!process.env.BIOLENS_SHA_MANIFEST)throw Error('Prepare a temporary SHA manifest first.');
export default defineConfig({testDir:'.',testMatch:'browser-sha-feasibility.spec.js',outputDir:path.join(path.dirname(process.env.BIOLENS_SHA_MANIFEST),'browser-artifacts'),timeout:120000,workers:1,retries:0,use:{headless:true,trace:'off',screenshot:'only-on-failure'},reporter:[['json']]});
