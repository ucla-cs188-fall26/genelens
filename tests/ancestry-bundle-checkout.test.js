import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,copyFile,readFile,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {bundleFiles,verifyBundleCheckout} from '../problems/v4/ancestry-reference/verify-bundle-checkout.mjs';
const bundle=fileURLToPath(new URL('../problems/v4/ancestry-reference/runtime-bundle/',import.meta.url));
const repository=fileURLToPath(new URL('../',import.meta.url));
test('actual working and committed bundle bytes verify without stdout line-ending conversion',async()=>{
 const result=await verifyBundleCheckout(bundle,{gitRef:'HEAD',repository});assert.equal(result.status,'verified');assert.deepEqual(result.workingTree.files,result.git.files);
 await assert.rejects(verifyBundleCheckout(bundle,{gitRef:'--unsafe',repository}),/Unsupported/);
 await assert.rejects(verifyBundleCheckout(bundle,{gitRef:'biolens-nonexistent-ref-for-regression',repository}));
});
test('normalized JSON corruption is rejected rather than parsed as equivalent evidence',async()=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'biolens-bundle-integrity-'));
 try{for(const name of bundleFiles)await copyFile(path.join(bundle,name),path.join(directory,name));
  const target=path.join(directory,'validation.json'),bytes=await readFile(target),text=bytes.toString('utf8'),changed=text.includes('\r\n')?text.replace(/\r\n/g,'\n'):text.replace(/\n/g,'\r\n');
  assert.notDeepEqual(Buffer.from(changed),bytes);await writeFile(target,changed);await assert.rejects(verifyBundleCheckout(directory),/digest mismatch/);
 }finally{await rm(directory,{recursive:true,force:true});}
});
