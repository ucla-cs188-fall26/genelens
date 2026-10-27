import test from 'node:test';
import assert from 'node:assert/strict';
import {projectionWorkControl,createProjectionWorkScope} from '../shared/projection-work.js';

function* child(options){const work=projectionWorkControl(options);for(let n=0;n<3;n++){const receipt=work.step('nested');if(receipt){yield receipt;work.check();}}}
function* parent(options){for(let n=0;n<4;n++)yield* child(options);return 'complete';}
function drain(work){const receipts=[];let next;do{next=work.next();if(!next.done)receipts.push(next.value);}while(!next.done);return {receipts,value:next.value};}

test('explicit shared scheduling scope bounds combined work across nested sub-quantum helper calls',()=>{
 const original=drain(parent({workQuantum:5}));assert.equal(original.receipts.length,0);assert.equal(original.value,'complete');
 const actual=drain(parent(createProjectionWorkScope({workQuantum:5})));assert.deepEqual(actual.receipts.map(item=>item.work),[5,10]);assert.equal(actual.value,'complete');assert.ok(actual.receipts.every(item=>item.phase==='nested'));
});

test('unbranded options retain their original getter reads without probing a new option name',()=>{
 const calls=[],options=new Proxy({get workQuantum(){calls.push('quantum');return 2;},get isCurrent(){calls.push('current');return ()=>true;}},{get(target,key,receiver){if(!['workQuantum','isCurrent'].includes(key))throw Error('new option probe');return Reflect.get(target,key,receiver);},getOwnPropertyDescriptor(){throw Error('new descriptor probe');}});
 const work=projectionWorkControl(options);assert.deepEqual(calls,['quantum','current']);assert.equal(work.step('first'),null);assert.equal(work.step('second').work,2);
});

test('shared currentness uses its original predicate and a clone never borrows its counter',()=>{
 let live=true;const scope=createProjectionWorkScope({workQuantum:5,isCurrent:()=>live}),first=projectionWorkControl(scope);for(let n=0;n<4;n++)assert.equal(first.step('original'),null);
 const clone=projectionWorkControl({...scope});assert.equal(clone.step('clone'),null);assert.equal(projectionWorkControl(scope).step('original').work,5);live=false;assert.throws(()=>projectionWorkControl(scope).step('retired'),{name:'AbortError'});assert.throws(()=>clone.step('retired'),{name:'AbortError'});
});
