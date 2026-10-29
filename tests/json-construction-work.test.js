import test from 'node:test';
import assert from 'node:assert/strict';
import {jsonConstructionWork} from '../shared/json-construction-work.js';
import {workspaceJSONShape} from '../server/workspace-json-publication.js';
import {createProjectionWorkScope,drainProjectionWork} from '../shared/projection-work.js';
for(const value of [null,true,0,-0,1e25,{omitted:undefined,array:[undefined,null],nested:{omitted:undefined,kept:'original'}},{id:'record',input:{sequence:'AACCGGTT'},result:{rows:[1,null,false]}},{unicode:'\u03b1\u{1F9EC}\ud800x\udfff',control:'\u0000\b\t\n\f\r"\\',nested:[{all:'original'}]}])test('bounded construction count equals actual original compact JSON shape '+typeof value,()=>{
 const text=JSON.stringify(value),before=structuredClone(value),actual=drainProjectionWork(jsonConstructionWork(value,{workQuantum:4}));assert.deepEqual(actual,workspaceJSONShape(text));assert.deepEqual(value,before);
});
test('large original string is counted cooperatively without serialization/copy and owner retirement stops the next unit',()=>{
 const value={sequence:'ACGT'.repeat(5000)},scope=createProjectionWorkScope({workQuantum:2048}),work=jsonConstructionWork(value,scope);let previous=0,yields=0,next;for(;;){next=work.next();if(next.done)break;assert.ok(next.value.work-previous<=2048);previous=next.value.work;yields++;}assert.ok(yields>=9);assert.deepEqual(next.value,workspaceJSONShape(JSON.stringify(value)));let current=true;const cancelled=jsonConstructionWork(value,createProjectionWorkScope({workQuantum:4,isCurrent:()=>current}));assert.equal(cancelled.next().done,false);current=false;assert.throws(()=>cancelled.next(),{name:'AbortError'});
});
test('plain construction counter invokes no accessor/coercion and grants no authority to unsupported DTOs',()=>{
 let calls=0;const value={get unsafe(){calls++;return 'not read';}};assert.throws(()=>drainProjectionWork(jsonConstructionWork(value)),{name:'UnpreparableInputError'});assert.equal(calls,0);const cycle={};cycle.self=cycle;assert.throws(()=>drainProjectionWork(jsonConstructionWork(cycle)),{name:'UnpreparableInputError'});assert.throws(()=>drainProjectionWork(jsonConstructionWork(new Date())),{name:'UnpreparableInputError'});
});

