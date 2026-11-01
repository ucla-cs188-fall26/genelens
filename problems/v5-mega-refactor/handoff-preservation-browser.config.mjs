import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './browser.config.mjs';

// Existing native feature assertions, using this branch's production build.
export default defineConfig({...base,
  testDir:fileURLToPath(new URL('../../e2e/',import.meta.url)),
  testMatch:[
    'v5-held-browse-wheel.spec.js',
    'v5-reference-tiny-zoom-colors.spec.js',
    'v5-graphical-selection-gesture.spec.js',
    'v5-human-default-motif-closed-panel.spec.js',
    'v5-owned-annotation-mutations.spec.js',
    'v5-scene-status-destinations.spec.js'
  ]
});
