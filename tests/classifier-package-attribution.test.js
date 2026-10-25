import test from 'node:test';
import assert from 'node:assert/strict';
import {createClassifierStageCapture} from '../server/classifier-stage-diagnostic.js';

function frame(path){const capture=createClassifierStageCapture();capture.feed('Timeout (0:00:25)!\r\n');const text=`  File "${path}", line 31 in <module>\r\n`;for(const character of text)capture.feed(character);return capture.status().stack[0];}
test('reported package paths distinguish same basename without retaining installation prefix',()=>{
 for(const [path,module,origin] of [
  ['C:\\PRIVATE-USER\\.venv\\Lib\\site-packages\\pandas\\core\\indexes\\api.py','pandas/core/indexes/api.py','site-packages'],
  ['/private/home/site-packages/pandas/io/api.py','pandas/io/api.py','site-packages'],
  ['/private/checkout/numpy/core/api.py','numpy/core/api.py','package-path'],
 ]){
  const value=frame(path);assert.deepEqual(value,{file:'api.py',line:31,function:'<module>',module,origin});assert.equal(JSON.stringify(value).includes('private'),false);assert.equal(JSON.stringify(value).includes('PRIVATE'),false);
 }
});
test('untrusted or malformed package paths retain only original bounded basename metadata',()=>{
 for(const path of ['/private/pandas/../secret/api.py','/private/pandas//api.py','/private/notpandas/api.py','/private/pandas/a b/api.py','/private/pandas/'+('x'.repeat(125))+'/api.py','/private/site-packages/evil/pandas/api.py']){
  const value=frame(path);if(value){assert.equal(value.module,undefined);assert.equal(value.origin,undefined);assert.equal(value.file,'api.py');}
 }
 assert.deepEqual(frame('C:\\PRIVATE\\numeric-predictor.py'),{file:'numeric-predictor.py',line:31,function:'<module>'});
 const capture=createClassifierStageCapture();capture.feed('Timeout (0:00:25)!\n');for(let i=0;i<20;i++)capture.feed('  File "/private/site-packages/sklearn/base.py", line 36 in <module>\n');assert.equal(capture.status().stack.length,8);assert.ok(capture.status().stack.every(value=>value.module==='sklearn/base.py'));
});
