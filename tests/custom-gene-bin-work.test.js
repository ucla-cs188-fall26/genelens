import test from 'node:test';
import assert from 'node:assert/strict';
import {aggregateWorkingGeneBins,aggregateWorkingGeneBinsWork} from '../shared/custom-gene-overview.js';
import {createProjectionWorkScope} from '../shared/projection-work.js';
function run(work){let next,yields=0;do{next=work.next();if(!next.done)yields++;}while(!next.done);return {value:next.value,yields};}
test('cooperative coverage bins preserve complete original fragments and source identity union',()=>{
 const genes=Array.from({length:5001},(_,index)=>({start:100+index%200,end:105+index%200,sourceIdentity:'original-'+Math.floor(index/2)}));
 const actual=run(aggregateWorkingGeneBinsWork(genes,100,300,128,createProjectionWorkScope({workQuantum:31})));assert.deepEqual(actual.value,aggregateWorkingGeneBins(genes,100,300));assert.ok(actual.yields>1000);assert.equal(genes.length,5001);assert.ok(actual.value.some(bin=>bin.geneCount>100));
});
test('cooperative bins retain empty, fractional overlap and explicit zero-bin behavior',()=>{
 for(const genes of [[],[{start:10,end:11,sourceIdentity:'a'}],[{start:9.5,end:13.25,sourceIdentity:'a'},{start:11,end:14,sourceIdentity:'a'},{start:11,end:14,sourceIdentity:'b'}]])for(const size of [0,1,20])for(const bins of [0,1,128])assert.deepEqual(run(aggregateWorkingGeneBinsWork(genes,10,size,bins,{workQuantum:2})).value,aggregateWorkingGeneBins(genes,10,size,bins));
});
test('retired cooperative bin work stops before the next source allocation',()=>{
 let live=true;const genes=Array.from({length:100},(_,i)=>({start:i,end:i+1,sourceIdentity:String(i)})),work=aggregateWorkingGeneBinsWork(genes,0,100,128,createProjectionWorkScope({workQuantum:2,isCurrent:()=>live}));assert.equal(work.next().done,false);live=false;assert.throws(()=>work.next(),{name:'AbortError'});
});
