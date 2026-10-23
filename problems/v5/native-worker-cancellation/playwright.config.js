import {defineConfig} from '@playwright/test';
// Root owns the existing Vite lifetime. This config never starts/reuses/kills a
// server and is deliberately outside the default e2e case census.
export default defineConfig({testDir:'.',testMatch:'worker-cancel.spec.js',workers:1,retries:0,timeout:120000,
 use:{baseURL:'http://127.0.0.1:5173',trace:'off',screenshot:'off'}});
