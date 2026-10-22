import {defineConfig} from '@playwright/test';
import path from 'node:path';
import baseline from './settings-browser.config.mjs';

const output=process.env.BIOLENS_BROWSER_EVIDENCE_OUTPUT;
if(!output||!path.isAbsolute(output))throw Error('An explicit absolute browser evidence directory is required.');
// Same owned Vite lifecycle, renderer, viewport, deadlines and worker policy.
// Only evidence placement changes; caller selects the reviewed existing cases.
export default defineConfig({...baseline,
 outputDir:path.join(output,'artifacts'),
 reporter:[['list'],['json',{outputFile:path.join(output,'report.json')}]],
});
