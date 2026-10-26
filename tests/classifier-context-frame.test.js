import test from 'node:test';
import assert from 'node:assert/strict';
import {createClassifierStageCapture} from '../server/classifier-stage-diagnostic.js';
const native=index=>`  File "<frozen importlib._bootstrap_external>", line ${index} in get_code\n`;
const frame=(path,line=31)=>`  File "${path}", line ${line} in <module>\n`;
function capture(tail,head=Array.from({length:8},(_,index)=>native(index+1)).join('')){const value=createClassifierStageCapture();value.feed('Timeout (0:00:25)!\nThread 0x123 (most recent call first):\n'+head+tail);value.finish();return value.status().stack;}
test('all-frozen head retains first7 and one bounded later package context with exact omitted count',()=>{
 const stack=capture(native(9)+native(10)+native(11)+frame('/PRIVATE/site-packages/pandas/core/indexes/api.py')+frame('/PRIVATE/numeric-predictor.py',28));
 assert.equal(stack.length,8);assert.deepEqual(stack.slice(0,7).map(value=>value.line),[1,2,3,4,5,6,7]);assert.equal(stack[7].module,'pandas/core/indexes/api.py');assert.equal(stack[7].omittedBefore,4);assert.equal(JSON.stringify(stack).includes('PRIVATE'),false);
});
test('fixed script is allowed context but arbitrary or malformed paths cannot supply it',()=>{
 const stack=capture(frame('/PRIVATE/user-data.py')+frame('/PRIVATE/site-packages/pandas/../secrets/api.py')+frame('/PRIVATE/numeric-predictor.py',28));
 assert.equal(stack.length,8);assert.deepEqual(stack[7],{file:'numeric-predictor.py',line:28,function:'<module>',omittedBefore:3});
});
test('informative original head remains unchanged and lookahead never adds ninth output',()=>{
 const head=frame('/PRIVATE/numeric-predictor.py',28)+Array.from({length:7},(_,index)=>native(index+2)).join('');
 const stack=capture(frame('/PRIVATE/site-packages/pandas/io/api.py'),head);assert.equal(stack.length,8);assert.equal(stack[0].file,'numeric-predictor.py');assert.equal(stack[7].line,8);assert.ok(stack.every(value=>value.omittedBefore===undefined));
});
test('bounded scan and separate thread leave frozen head unchanged when no eligible same-section context exists',()=>{
 const beyond=capture(Array.from({length:57},(_,index)=>native(index+9)).join('')+frame('/PRIVATE/site-packages/pandas/io/api.py'));assert.equal(beyond[7].line,8);assert.ok(beyond.every(value=>value.omittedBefore===undefined));
 const other=capture('Thread 0x456 (most recent call first):\n'+frame('/PRIVATE/numeric-predictor.py',28));assert.equal(other[7].line,8);assert.ok(other.every(value=>value.omittedBefore===undefined));
});
test('privacy-discarded syntactic frames count toward the explicit gap and fixed scan bound',()=>{
 const privateRows=frame('/PRIVATE/customer🧬.py')+`  File "/PRIVATE/customer.py", line 40 in private function name\n`+`  File "/PRIVATE/customer.py", line 41 in ${'x'.repeat(81)}\n`;
 const stack=capture(privateRows+frame('/PRIVATE/predict-classifier.py',31));assert.equal(stack[7].file,'predict-classifier.py');assert.equal(stack[7].omittedBefore,4);assert.equal(JSON.stringify(stack).includes('customer'),false);
 const boundary=capture(Array.from({length:55},(_,index)=>native(index+9)).join('')+frame('/PRIVATE/numeric-predictor.py',28));assert.equal(boundary[7].file,'numeric-predictor.py');assert.equal(boundary[7].omittedBefore,56);
 const second=capture('Timeout (0:00:25)!\n'+frame('/PRIVATE/numeric-predictor.py',28));assert.equal(second[7].line,8);
});
