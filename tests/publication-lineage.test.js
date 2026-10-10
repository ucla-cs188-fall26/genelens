import test from 'node:test';import assert from 'node:assert/strict';
import {recordPhasePublication} from '../shared/phase-diagnostic.js';
import {createAutomaticPublisher} from '../shared/automatic-presentation.js';
const host=()=>({performance:{now:()=>1},__BIOLENS_PHASE_DIAGNOSTIC__:{enabled:true,records:[],counts:{},dropped:{},errors:[]}});
test('disabled publication never reads fields, objects or clock; enabled records numeric identities only',()=>{
 const poison=new Proxy({},{get(){throw Error('read');},ownKeys(){throw Error('enumeration');}});
 assert.doesNotThrow(()=>recordPhasePublication({performance:{now(){assert.fail('clock');}}},poison));
 const h=host(),owner={},result=poison;
 recordPhasePublication(h,{stage:'enqueue',reason:'ready',publisher:owner,result,generation:2,dna:'SECRET',sourceId:'SECRET'});
 recordPhasePublication(h,{stage:'commit',publisher:owner,result,previous:null,requestId:3});
 const [a,b]=h.__BIOLENS_PHASE_DIAGNOSTIC__.records;assert.equal(a.publisherId,b.publisherId);assert.equal(a.resultId,b.resultId);assert.equal(b.previousId,0);
 assert.equal(JSON.stringify(a).includes('SECRET'),false);assert.equal('result'in a,false);assert.equal('publisher'in a,false);
 recordPhasePublication(h,{stage:'worker',publisher:{},result:{},generation:NaN,requestId:'SECRET'});assert.notEqual(h.__BIOLENS_PHASE_DIAGNOSTIC__.records[2].publisherId,a.publisherId);
 assert.equal('requestId'in h.__BIOLENS_PHASE_DIAGNOSTIC__.records[2],false);
});
test('publication bounds, invalid stages and hostile diagnostics are isolated',()=>{
 const h=host();recordPhasePublication(h,{stage:'SECRET'});assert.equal(h.__BIOLENS_PHASE_DIAGNOSTIC__.records.length,0);
 for(let i=0;i<1003;i++)recordPhasePublication(h,{stage:'bind',result:{}});
 assert.equal(h.__BIOLENS_PHASE_DIAGNOSTIC__.records.length,1000);assert.equal(h.__BIOLENS_PHASE_DIAGNOSTIC__.dropped.publication,3);
 h.performance.now=()=>{throw Error('clock');};assert.doesNotThrow(()=>recordPhasePublication(h,{stage:'commit'}));assert.equal(h.__BIOLENS_PHASE_DIAGNOSTIC__.errors.length,1);
});
test('publisher logs attempted stale/replayed updater without changing literal-clear or snapshot behavior',()=>{
 const previousWindow=globalThis.window,h=host();globalThis.window=h;
 try{
  let context={owner:'w',historyIndex:null,genome:'g',chrom:'c',start:0,sequence:'A',revision:'r',domain:'project'},value=null;const updates=[];
  const publisher=createAutomaticPublisher({readContext:()=>context,transition:apply=>apply(),setPresentation:update=>{updates.push(update);if(typeof update!=='function')value=update;}});
  const result={owner:'w',source:{...context},motifs:{hits:[]}};
  publisher.publish(result,'ready');const ready=updates[0];value=ready(value);assert.strictEqual(value,result);
  publisher.invalidateDraft({...context,sequence:'T',revision:'draft'});assert.strictEqual(updates[1],null);assert.equal(value,null);
  assert.equal(ready(value),null);assert.equal(ready(value),null);assert.strictEqual(publisher.getLatest('w'),result);
  const records=h.__BIOLENS_PHASE_DIAGNOSTIC__.records.filter(r=>r.type==='publication'),attempts=records.filter(r=>r.stage==='updater');
  assert.deepEqual(attempts.map(r=>r.accepted),[true,false,false]);assert.ok(attempts.every(r=>r.publisherId===records[0].publisherId));
  assert.equal(records.some(r=>r.stage==='commit'),false,'updater execution is not a commit claim');
  assert.equal(records.find(r=>r.reason==='draft-clear').resultId,0);
 }finally{if(previousWindow===undefined)delete globalThis.window;else globalThis.window=previousWindow;}
});
