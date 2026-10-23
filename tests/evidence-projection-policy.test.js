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

test('nested repeated wire composites deduplicate private leaf identity but retain exact registered producer association',async()=>{
 const {estimateEvidenceProjection}=await library(),{createEvidenceCompositeOwnership}=await import('../src/evidence-payload-ownership.js'),f=wireFixture(),a=f.fund(400,5),alias=a.ownership.retain(),first=createEvidenceCompositeOwnership([a.ownership,alias],f.scope),second=createEvidenceCompositeOwnership([first,a.ownership,first],f.scope);
 try{const result=estimateEvidenceProjection({scope:f.scope,inputs:[{data:a.data,ownership:second}],intentUnits:0,aliasCount:1,binCount:128});assert.equal(result.counts.frameBytes,400);assert.equal(result.counts.rows,5);}
 finally{a.ownership.release();alias.release();first.release();second.release();}
});

test('actual client and strict-reader root/terminal handoffs register only their exact immutable producer views',async()=>{
 const {fetchEvidenceProgress}=await import('../src/evidence-progress-client.js'),{evidenceWireResponse}=await import('./helpers/evidence-wire-response.js'),{registerEvidencePayloadView}=await import('../src/evidence-payload-ownership.js'),{estimateEvidenceProjection}=await library();
 const f=wireFixture(),original=globalThis.fetch,ticket=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,readers:1,retainedBytes:100000,rowSlots:1000}});await ticket.ready;
 const owners=[];let rootOwner,terminalOwner,terminalPayload,root;
 const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;};
 const retain=(payload,allocation,role)=>{const pin=ticket.retain({token:payload,cost:{...zero,retainedBytes:2*allocation.frameBytes,rowSlots:allocation.rows}}),owner=createEvidencePayloadOwnership({...f.scope,pin,payload,allocation:{...allocation,kind:'wire',role}});owners.push(owner);return owner;};
 try{
  globalThis.fetch=async url=>evidenceWireResponse(url,{sourceVersion:'v1',features:[{id:'original',start:1,end:2}]},{sourceTrack:'provider'});
  const result=freeze(await fetchEvidenceProgress({intent:{id:'visible',catalogId:'catalog',sourceTrack:'provider',source:'UCSC',assembly:'hg38'},assembly:'hg38',chrom:'chr1',tile:{start:0,end:16},onPage:(payload,allocation)=>rootOwner=retain(payload,allocation,'page'),onRoot:value=>{root=freeze(value);registerEvidencePayloadView(rootOwner,root,{kind:'root',id:'visible'},f.scope);},onValidatedTerminal:(payload,allocation)=>{terminalPayload=payload;terminalOwner=retain(payload,allocation,'terminal');},onReaderCleanup:receipt=>{assert.equal(receipt.status,'confirmed');ticket.finish();ticket.release();}}));
  registerEvidencePayloadView(terminalOwner,result,{kind:'alias',id:'visible',base:terminalPayload},f.scope);
  assert.equal(estimateEvidenceProjection({scope:f.scope,inputs:[{data:root,ownership:rootOwner}],intentUnits:0,aliasCount:1,binCount:16}).counts.rows,1);
  assert.equal(estimateEvidenceProjection({scope:f.scope,inputs:[{data:result,ownership:terminalOwner}],intentUnits:0,aliasCount:1,binCount:16}).counts.rows,1);
  assert.throws(()=>registerEvidencePayloadView(rootOwner,freeze({...root,sourceVersions:['forged']}),{kind:'root',id:'visible'},f.scope));
 }finally{globalThis.fetch=original;for(const owner of owners)owner.release();ticket.release();ticket.finish();assert.deepEqual(f.scope.ledger.diagnostics().used,zero);}
});
