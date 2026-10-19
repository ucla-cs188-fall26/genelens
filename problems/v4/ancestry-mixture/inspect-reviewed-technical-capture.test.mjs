import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {inspectReviewedCapture} from './inspect-reviewed-technical-capture.mjs';

test('import exposes callable entry; this fixture does not invoke positive inspection',()=>{
 assert.equal(typeof inspectReviewedCapture,'function');
});

test('CLI rejects missing, wrong and additional authority flags before inspecting captured metadata',()=>{
 const entry=fileURLToPath(new URL('./inspect-reviewed-technical-capture.mjs',import.meta.url));
 for(const args of [[],['--inspect'],['--inspect-reviewed-metadata','--extra']]){
  const result=spawnSync(process.execPath,[entry,...args],{encoding:'utf8',timeout:5000,maxBuffer:65536,windowsHide:true});
  assert.equal(result.error,undefined);assert.notEqual(result.status,0);
  assert.equal(result.stdout,'');assert.match(result.stderr,/Explicit --inspect-reviewed-metadata required/);
 }
});
