import {defineConfig,mergeConfig} from 'vite';
import {fileURLToPath} from 'node:url';
import baseline from '../../vite.config.js';
// Explicit test-only entry; the production index and configuration are untouched.
// Build into the already built isolated server dist without deleting its assets.
export default mergeConfig(baseline,defineConfig({
 root:fileURLToPath(new URL('../../',import.meta.url)),
 build:{emptyOutDir:false,rollupOptions:{input:fileURLToPath(new URL('./recorded-panel-native.html',import.meta.url))}}
}));
