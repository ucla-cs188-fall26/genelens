import test from 'node:test';import assert from 'node:assert/strict';
import React,{act,Suspense,startTransition} from 'react';import {createRoot} from '@react-three/fiber';
import {sequenceGC,useSequenceGC} from '../src/use-sequence-gc.js';
const scope={owner:'w',genome:'custom',chrom:'x',start:0,reference:'ACGT',sourceVersion:'v',historyIndex:null,domain:'project'};
const edit=(previous,id,start,end,replacement)=>({sequence:previous.sequence.slice(0,start)+replacement+previous.sequence.slice(end),context:{...previous.context,revision:{id,parentId:previous.context.revision.id,edit:{start,end,sequence:replacement,removed:previous.sequence.slice(start,end)}}}});
async function mounted(run){
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT,descriptor=Object.getOwnPropertyDescriptor(String.prototype,'charCodeAt'),canvas={width:20,height:20},root=createRoot(canvas);let deriving=false,value,scanned=0;
 function Harness(props){deriving=true;try{value=useSequenceGC(props.sequence,props.context);}finally{deriving=false;}if(props.suspend)throw props.suspend;return null;}
 const render=async(props,transition=false)=>{scanned=0;await act(async()=>{const apply=()=>root.render(React.createElement(Suspense,{fallback:null},React.createElement(Harness,props)));if(transition)startTransition(apply);else apply();});return {value,scanned};};
 try{globalThis.IS_REACT_ACT_ENVIRONMENT=true;Object.defineProperty(String.prototype,'charCodeAt',{...descriptor,value:function(i){if(deriving)scanned++;return descriptor.value.call(this,i);}});await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await run(render);}finally{await act(async()=>root.unmount());Object.defineProperty(String.prototype,'charCodeAt',descriptor);if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
test('committed direct edits count only changed UTF16 units; malformed/source/replay changes fall back exactly',()=>mounted(async render=>{
 let current={sequence:'ACGT'.repeat(25000),context:{...scope,revision:{id:'r0'}}};assert.equal((await render(current)).scanned,100000);
 for(let i=0;i<16;i++){const next=edit(current,'r'+(i+1),i*3,i*3+i%3,['G','NN','\ud83e\uddec',''][i%4]);const actual=await render(next);assert.equal(actual.value,sequenceGC(next.sequence));assert.equal(actual.scanned,next.sequence===current.sequence?0:i%3+next.context.revision.edit.sequence.length);current=next;}
 assert.equal((await render({...current,context:{...current.context,sourceVersion:'other'}})).scanned,0,'unchanged DNA remains memoized');
 for(const patch of [{owner:'other'},{genome:'hg38'},{chrom:'y'},{start:8},{sourceVersion:'new'},{reference:'other'},{historyIndex:0},{domain:'reference'}]){const next=edit(current,'next-'+JSON.stringify(patch),0,1,current.sequence[0]==='G'?'A':'G');next.context={...next.context,...patch};const actual=await render(next);assert.equal(actual.scanned,next.sequence.length);assert.equal(actual.value,sequenceGC(next.sequence));await render(current);}
 for(const bad of [{parentId:'skipped'},{edit:{start:-1,end:0,sequence:'G',removed:''}},{edit:{start:0,end:1,sequence:'G',removed:'WRONG'}}]){const next=edit(current,'bad',0,1,current.sequence[0]==='G'?'A':'G');next.context.revision={...next.context.revision,...bad};assert.equal((await render(next)).scanned,next.sequence.length);await render(current);}
 const forged=edit(current,'forged',0,1,'G');forged.sequence='TTTT';assert.equal((await render(forged)).value,'0.0');
}));
test('suspended uncommitted render cannot replace the committed incremental baseline',()=>mounted(async render=>{
 const base={sequence:'ACGT'.repeat(25000),context:{...scope,revision:{id:'base'}}};await render(base);
 const abandoned=edit(base,'abandoned',0,1,'G');await render({...abandoned,suspend:new Promise(()=>{})},true);
 const final=edit(base,'final',1,2,'A'),actual=await render(final);
 assert.equal(actual.value,sequenceGC(final.sequence));assert.equal(actual.scanned,2,'uses committed base, not abandoned revision');
}));
