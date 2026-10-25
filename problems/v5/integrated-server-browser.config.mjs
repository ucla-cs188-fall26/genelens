import {defineConfig} from '@playwright/test';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import baseline from '../../playwright.config.js';

// Original API-backed cases need the real application server and a freshly built
// UI. Evidence and server data are isolated from the user's workspace storage.
const output=process.env.BIOLENS_BROWSER_EVIDENCE_OUTPUT;
if(!output||!path.isAbsolute(output))throw Error('An absolute fresh browser evidence directory is required.');
const root=fileURLToPath(new URL('../../',import.meta.url)),port=3111;
export default defineConfig({...baseline,testDir:path.join(root,'e2e'),workers:1,
 outputDir:path.join(output,'artifacts'),
 reporter:[['list'],['json',{outputFile:path.join(output,'report.json')}]],
 use:{...baseline.use,baseURL:`http://127.0.0.1:${port}`},
 webServer:{command:'node server/index.js',cwd:root,url:`http://127.0.0.1:${port}`,reuseExistingServer:false,timeout:baseline.webServer.timeout,
  env:{NODE_ENV:'production',PORT:String(port),HOST:'127.0.0.1',BIOLENS_DATA:path.join(output,'server-data')}}
});
