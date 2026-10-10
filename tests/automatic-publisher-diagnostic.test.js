import test from 'node:test';
import assert from 'node:assert/strict';
import {createAutomaticPublisher} from '../shared/automatic-presentation.js';

test('publisher enqueue markers are fixed, emitted outside updaters and only on actual enqueue',()=>{
 const prior=Object.getOwnPropertyDescriptor(globalThis,'window');
 const collector={enabled:true,records:[],counts:{},dropped:{}};
 Object.defineProperty(globalThis,'window',{configurable:true,value:{__BIOLENS_PHASE_DIAGNOSTIC__:collector,performance:{now:()=>17}}});
 try{
  let context={owner:'A',historyIndex:null,domain:'project',sequence:'ACGT',genome:'g',chrom:'c',start:0,revision:'r'},scheduled;
  const result={owner:'A',source:{...context}},updates=[];
  const publisher=createAutomaticPublisher({readContext:()=>context,setPresentation:value=>updates.push(value),transition:fn=>{scheduled=fn;}});
  const labels=()=>collector.records.filter(x=>x.type==='trigger').map(x=>x.label);
  publisher.publish({...result,owner:'foreign'},'ready');assert.deepEqual(labels(),[]);
  publisher.publish(result,'ready');assert.deepEqual(labels(),[],'not yet enqueued by delayed scheduler');
  scheduled();assert.deepEqual(labels(),['automatic-enqueue-ready']);
  const updater=updates.at(-1);assert.equal(updater(null),result);assert.equal(updater(null),result);assert.equal(labels().length,1,'replaying updater does not record');
  publisher.publish(result,'partial-pending');assert.equal(labels().at(-1),'automatic-enqueue-immediate');
  publisher.invalidateDraft({...context,sequence:'TCGT',revision:'draft'});assert.equal(labels().at(-1),'automatic-enqueue-draft-clear');const count=labels().length;
  publisher.publish(null,'pending');publisher.invalidateDraft({...context,sequence:'TCGT'});assert.equal(labels().length,count,'literal clear already enqueued');
  publisher.publish(result,'ready');scheduled();context={...context,revision:'new'};publisher.reconcileContext();assert.equal(labels().at(-1),'automatic-enqueue-reconcile');
  assert.equal(JSON.stringify(collector.records).includes('ACGT'),false);
 }finally{if(prior)Object.defineProperty(globalThis,'window',prior);else delete globalThis.window;}
});
test('disabled publisher diagnostics read no clock and retain original setter error and updater behavior',()=>{
 const prior=Object.getOwnPropertyDescriptor(globalThis,'window');let reads=0;
 Object.defineProperty(globalThis,'window',{configurable:true,value:{performance:{now:()=>{reads++;throw Error('clock');}}}});
 try{
  const context={owner:'A',historyIndex:null,domain:'project',sequence:'A',genome:'g',chrom:'c',start:0,revision:'r'},result={owner:'A',source:context};
  let value=null;const publisher=createAutomaticPublisher({readContext:()=>context,transition:fn=>fn(),setPresentation:next=>{value=typeof next==='function'?next(value):next;}});
  publisher.publish(result,'ready');assert.equal(value,result);publisher.invalidateDraft({...context,sequence:'T'});assert.equal(value,null);assert.equal(reads,0);
  const error=Error('setter');const broken=createAutomaticPublisher({readContext:()=>context,transition:fn=>fn(),setPresentation:()=>{throw error;}});
  assert.throws(()=>broken.publish(result,'ready'),e=>e===error);assert.equal(reads,0);
 }finally{if(prior)Object.defineProperty(globalThis,'window',prior);else delete globalThis.window;}
});
