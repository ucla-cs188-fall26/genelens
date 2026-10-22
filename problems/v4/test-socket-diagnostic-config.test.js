import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
test('separate config preserves actual original settings and normalizes only relative test root',async()=>{
 const file=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../playwright.config.js');
 const previous=process.env.BIOLENS_SOCKET_BASE_CONFIG;process.env.BIOLENS_SOCKET_BASE_CONFIG=file;
 try{const original=(await import(pathToFileURL(file).href)).default;const diagnostic=(await import('./socket-diagnostic-playwright.config.js')).default;
  assert.equal(diagnostic.webServer,undefined);assert.equal(diagnostic.testDir,path.resolve(path.dirname(file),original.testDir||'e2e'));
  const {webServer:oldServer,testDir:oldRoot,...rest}=original;const {webServer:newServer,testDir:newRoot,...actual}=diagnostic;assert.deepEqual(actual,rest);
  assert.equal(diagnostic.timeout,120000);assert.equal(diagnostic.expect.timeout,20000);assert.equal(diagnostic.workers,1);
 }finally{if(previous===undefined)delete process.env.BIOLENS_SOCKET_BASE_CONFIG;else process.env.BIOLENS_SOCKET_BASE_CONFIG=previous;}
});
