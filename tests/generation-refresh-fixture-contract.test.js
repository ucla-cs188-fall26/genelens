import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('multipage generation fixture shares API routing, observes actual sibling lock completion and always releases owned waits',async()=>{
 const source=(await readFile(new URL('../e2e/v4-generation-recovery-archive.spec.js',import.meta.url),'utf8')).replace(/\r\n/g,'\n');
 const route=source.indexOf("await page.context().route('**/api/**'"),sibling=source.indexOf('sibling=await page.context().newPage()'),barrier=source.indexOf('await expect.poll(()=>sibling.evaluate(()=>window.__generationFixtureLockCompletions||0)).toBeGreaterThan(0)'),hold=source.indexOf('await page.evaluate(key=>{navigator.locks.request(key,');
 assert.ok(route>=0&&route<sibling&&sibling<barrier&&barrier<hold);assert.doesNotMatch(source,/await page\.route\(['"]\*\*\/api\/\*\*/);
 assert.match(source,/const locks=navigator\.locks,forward=locks\.request\.bind\(locks\)/);assert.match(source,/const operation=forward\(\.\.\.args\)/);assert.match(source,/operation\.finally\(/,'Completion observes the original promise; no fake grant/callback execution');
 const cleanup=source.slice(source.lastIndexOf('}finally{'));for(const fragment of ['releaseArchiveResponse();','window.__releaseGenerationArchiveLock?.()','releasePending?.(','await pendingRun.catch(','await sibling.close()'])assert.ok(cleanup.includes(fragment),fragment);
});
