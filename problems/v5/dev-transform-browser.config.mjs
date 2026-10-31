import {defineConfig} from '@playwright/test';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import baseline from '../../playwright.config.js';

// Test-only actual development transforms, with independent API/data/ports.
const output=process.env.BIOLENS_BROWSER_EVIDENCE_OUTPUT;
if(!output||!path.isAbsolute(output))throw Error('An absolute fresh browser evidence directory is required.');
const root=fileURLToPath(new URL('../../',import.meta.url));
export default defineConfig({...baseline,testDir:path.join(root,'e2e'),workers:1,
 outputDir:path.join(output,'artifacts'),
 reporter:[['list'],['json',{outputFile:path.join(output,'report.json')}]],
 use:{...baseline.use,baseURL:'http://127.0.0.1:5174'},
 webServer:[
  {command:'node server/index.js',cwd:root,url:'http://127.0.0.1:3111/api/health',reuseExistingServer:false,timeout:baseline.webServer.timeout,
   env:{NODE_ENV:'development',PORT:'3111',HOST:'127.0.0.1',PUBLIC_ORIGIN:'http://127.0.0.1:5174',BIOLENS_DATA:path.join(output,'server-data')}},
  {command:'node problems/v5/dev-transform-vite.mjs',cwd:root,url:'http://127.0.0.1:5174',reuseExistingServer:false,timeout:baseline.webServer.timeout}
 ]
});
