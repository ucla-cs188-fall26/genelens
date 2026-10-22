import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import baseline from '../../playwright.config.js';
const root=fileURLToPath(new URL('../../',import.meta.url));
// Focused isolated headless browser evidence; unchanged original deadlines and
// browser renderer policy. All application API calls in these cases are mocked.
export default defineConfig({...baseline,testDir:fileURLToPath(new URL('../../e2e',import.meta.url)),workers:1,
 use:{...baseline.use,baseURL:'http://127.0.0.1:5195'},
 webServer:{command:'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5195 --strictPort',cwd:root,url:'http://127.0.0.1:5195',reuseExistingServer:false,timeout:baseline.webServer.timeout},
});
