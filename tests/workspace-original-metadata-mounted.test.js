import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';

test('actual WorkspaceInspector arrival does not serialize whole original nested metadata behind clipped pixels',async()=>{
 let serialized=0;const original=Array.from({length:1001},(_,index)=>({ordinal:index,unknown:{exact:'original-'+index}}));
 Object.defineProperty(original,'toJSON',{value(){serialized++;return this.slice();}});
 const selected={id:'original',name:'SIMULATED original',start:0,end:10,details:{original,untouched:false}};
 await mountedChrome('WorkspaceInspector',{open:true,selected,tracks:[],isLive:false,decode:value=>value,assembly:'custom',chrom:'SIMULATED',annotationLibrary:[],sequenceLength:40,gcContent:'50',annotationCount:0,user:{id:'actor',name:'SIMULATED actor'},peers:[]},async()=>{
  assert.equal(serialized,0);assert.equal(selected.details.original,original);assert.equal(original.length,1001);
 });
});
