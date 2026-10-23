import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import baseline from '../integrated-browser.config.mjs';

// Preserve the reviewed browser policy and own the strict-port Vite lifecycle.
// Evidence placement remains mandatory through the integrated configuration.
export default defineConfig({...baseline,
 testDir:fileURLToPath(new URL('./',import.meta.url)),
 testMatch:'worker-cancel.spec.js',
});
