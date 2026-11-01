import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import base from './shared-evidence-browser.config.mjs';
export default defineConfig({...base,testDir:fileURLToPath(new URL('../../e2e/',import.meta.url)),testMatch:[
 'v5-codon-preference-controls.spec.js',
 'v5-assembly-read-membership.spec.js',
 'v5-haplotype-read-membership.spec.js',
 'v5-breeding-route-result.spec.js',
 'v5-knockout-empty-result.spec.js',
 'v5-metabolic-preparation-controls.spec.js',
 'v4-ancestry-classifier.spec.js',
]});
