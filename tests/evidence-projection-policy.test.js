import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvidenceResourceLedger} from '../shared/evidence-resource-ledger.js';
import {createEvidencePayloadOwnership} from '../src/evidence-payload-ownership.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
export function wireFixture(){
 const sessionToken={};let current=true;
 const ledger=createEvidenceResourceLedger({actorId:'actor',sessionToken,isCurrent:()=>current,capacity:{...zero,readers:1,retainedBytes:100000,rowSlots:1000},foregroundReserve:zero});
 const scope={ledger,actorId:'actor',sessionToken};
 function fund(frameBytes,rows,role='terminal'){
  const features=Object.freeze(Array.from({length:rows},(_,i)=>Object.freeze({id:'row-'+i,start:i,end:i+1})));
  const payload=Object.freeze({id:'catalog',features,start:0,end:100,sourceVersion:'v1',sourceVersions:Object.freeze(['v1']),versionStatus:'consistent',status:'ready',truncated:false,completeness:Object.freeze({complete:true,returned:rows})});
  const cost={...zero,retainedBytes:2*frameBytes,rowSlots:rows},ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...cost,readers:1}}),pin=ticket.retain({token:payload,cost});
  const ownership=createEvidencePayloadOwnership({...scope,pin,payload,allocation:{kind:'wire',role,frameBytes,rows}});ticket.finish();ticket.release();return {data:payload,ownership};
 }
 return {scope,fund,retire(){current=false;ledger.dispose();}};
}
const library=()=>import('../shared/evidence-projection-policy.js');
test('projection preflight uses exact approved logical vectors before any output construction',async()=>{
 const {estimateEvidenceProjection,estimateEvidenceEnvelope}=await library(),f=wireFixture(),a=f.fund(400,5),b=f.fund(600,5);
 try{
  const result=estimateEvidenceProjection({scope:f.scope,inputs:[a,b],intentUnits:20,aliasCount:2,binCount:128});
  assert.deepEqual(result.reservation,{readers:0,transientBytes:533488,retainedBytes:531448,rowSlots:8584,keySlots:12400});
  assert.deepEqual(result.retainedCost,{...zero,retainedBytes:531448,rowSlots:4232});
  assert.deepEqual(result.counts,{frameBytes:1000,rows:10,versionEntries:4,pageSlots:2,intentUnits:20,aliasCount:2,binCount:128});
  assert.ok(Object.isFrozen(result)&&Object.isFrozen(result.reservation)&&Object.isFrozen(result.retainedCost)&&Object.isFrozen(result.counts));
  const envelope=estimateEvidenceEnvelope({intentUnits:20,aliasCount:2});
  assert.deepEqual(envelope.reservation,{readers:0,transientBytes:5200,retainedBytes:3112,rowSlots:96,keySlots:176});assert.deepEqual(envelope.retainedCost,{...zero,retainedBytes:3112,rowSlots:48});
 }finally{a.ownership.release();b.ownership.release();}
});
test('null gaps retain positional slots and aliases conservatively count each projection without JSON serialization',async()=>{
 const {estimateEvidenceProjection}=await library(),f=wireFixture(),a=f.fund(400,5),original=JSON.stringify;let result;
 try{
  JSON.stringify=()=>{throw Error('projection estimator must not serialize derived output');};
  result=estimateEvidenceProjection({scope:f.scope,inputs:[a,null,a],intentUnits:0,aliasCount:3,binCount:3});
 }finally{JSON.stringify=original;a.ownership.release();}
 assert.equal(result.counts.frameBytes,800);assert.equal(result.counts.rows,10);assert.equal(result.counts.pageSlots,3);assert.equal(result.counts.binCount,3);
});
test('same features with forged top-level metadata, plain clones, foreign and retired producers refuse',async()=>{
 const {estimateEvidenceProjection}=await library(),f=wireFixture(),other=wireFixture(),a=f.fund(400,5);
 const estimate=(data,scope=f.scope)=>estimateEvidenceProjection({scope,inputs:[{data,ownership:a.ownership}],intentUnits:0,aliasCount:1,binCount:128});
 try{
  for(const data of [{...a.data},{...a.data,sourceVersions:['forged']},{...a.data,unexpected:'arbitrary metadata'},{...a.data,features:structuredClone(a.data.features)}])assert.throws(()=>estimate(data));
  assert.throws(()=>estimate(a.data,other.scope));f.retire();assert.throws(()=>estimate(a.data));
 }finally{a.ownership.release();}
});
test('exact private producer alias registration preserves metadata and rejects changed values with the same feature array',async()=>{
 const {estimateEvidenceProjection}=await library(),{registerEvidencePayloadView}=await import('../src/evidence-payload-ownership.js'),f=wireFixture(),a=f.fund(400,5),alias=Object.freeze({...a.data,id:'visible-alias'});
 try{
  registerEvidencePayloadView(a.ownership,alias,{kind:'alias',id:'visible-alias',base:a.data},f.scope);
  assert.equal(estimateEvidenceProjection({scope:f.scope,inputs:[{data:alias,ownership:a.ownership}],intentUnits:0,aliasCount:1,binCount:128}).counts.rows,5);
  assert.throws(()=>registerEvidencePayloadView(a.ownership,Object.freeze({...alias,sourceVersions:Object.freeze(['forged'])}),{kind:'alias',id:'visible-alias',base:a.data},f.scope));
 }finally{a.ownership.release();}
});
test('checked overflow and invalid bin/count descriptors refuse without huge allocations or output work',async()=>{
 const {estimateEvidenceProjection,estimateEvidenceEnvelope}=await library(),f=wireFixture(),a=f.fund(400,5);
 try{
  assert.throws(()=>estimateEvidenceProjection({scope:f.scope,inputs:[a],intentUnits:Number.MAX_SAFE_INTEGER,aliasCount:1,binCount:128}),{name:'ResourceLimitError'});
  assert.throws(()=>estimateEvidenceEnvelope({intentUnits:0,aliasCount:Number.MAX_SAFE_INTEGER}),{name:'ResourceLimitError'});
  for(const binCount of [-1,129,1.5,NaN])assert.throws(()=>estimateEvidenceProjection({scope:f.scope,inputs:[a],intentUnits:0,aliasCount:1,binCount}));
 }finally{a.ownership.release();}
});
