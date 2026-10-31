import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {pythonRuntime} from '../server/python.js';
test('original base/chat pretrained functions do not import training adapters, while train/generate still require them',async()=>{
 const runtime=await pythonRuntime(),{stdout}=await promisify(execFile)(runtime.exe,[...runtime.args,fileURLToPath(new URL('./helpers/pretrained-without-peft-smoke.py',import.meta.url)),fileURLToPath(new URL('../ml/function_dna.py',import.meta.url))],{windowsHide:true,timeout:20000});
 const result=JSON.parse(stdout.trim());assert.equal(result.base,true);assert.equal(result.chat,true);assert.equal(result.trainingAdapterStillRequired,true);
});
