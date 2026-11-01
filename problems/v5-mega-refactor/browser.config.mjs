import {defineConfig} from '@playwright/test';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
const output=process.env.BIOLENS_BROWSER_EVIDENCE_OUTPUT;
if(!output||!path.isAbsolute(output))throw Error('Absolute isolated evidence directory required.');
const cwd=process.env.BIOLENS_MEGA_BASELINE==='1'?path.join(root,'problems/v5-mega-baseline'):root;
export default defineConfig({testDir:path.join(root,'problems/v5-mega-refactor'),testMatch:['zoom-loading.spec.js','transcript-labels.spec.js','transcript-label-inspection.spec.js','transcript-caption-dom.spec.js'],workers:1,timeout:120000,expect:{timeout:20000},outputDir:path.join(output,'artifacts'),reporter:[['list'],['json',{outputFile:path.join(output,'report.json')}]],use:{baseURL:'http://127.0.0.1:3111',viewport:{width:1440,height:1000},trace:'off',screenshot:'only-on-failure',launchOptions:{args:['--use-angle=d3d11','--ignore-gpu-blocklist','--enable-webgl']}},webServer:{command:'node server/index.js',cwd,url:'http://127.0.0.1:3111',reuseExistingServer:false,timeout:60000,env:{NODE_ENV:'production',HOST:'127.0.0.1',PORT:'3111',BIOLENS_DATA:path.join(output,'server-data')}}});
