import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvidenceResourceLedger} from '../shared/evidence-resource-ledger.js';
import {createEvidencePayloadOwnership} from '../src/evidence-payload-ownership.js';
import {createOwnedEvidenceCache} from '../src/evidence-owned-cache.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
function fixture(run){
 const sessionToken={},scope={actorId:'actor',sessionToken};scope.ledger=createEvidenceResourceLedger({...scope,isCurrent:()=>true,capacity:{...zero,readers:2,retainedBytes:100000,rowSlots:1000},foregroundReserve:zero});
 const cache=createOwnedEvidenceCache({...scope,isCurrent:()=>true,maxEntries:20,maxBytes:1000000});
 const key=(suffix,source='source',chrom='chr1')=>JSON.stringify([source,chrom])+':'+suffix;
 function put(suffix,overrides={},source='source',chrom='chr1'){
  const version=overrides.sourceVersion??'v1',value=Object.freeze({id:'source',kind:'genes',type:'genePred',features:Object.freeze([Object.freeze({id:'original-gene',start:3000,end:3001,anchor:Object.freeze({assembly:'hg38',contig:chrom,coordinateDomain:'reference',start0:3000,end0:3001})})]),status:'ready',truncated:false,sourceVersion:version,sourceVersions:Object.freeze([version]),versionStatus:'consistent',retrievals:Object.freeze([Object.freeze({start:0,end:8192,sourceVersion:version})]),completeness:Object.freeze({complete:true,returned:1}),...overrides});
  const cost={...zero,retainedBytes:1000,rowSlots:value.features.length},ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:cost}),pin=ticket.retain({token:value,cost}),ownership=createEvidencePayloadOwnership({...scope,pin,payload:value,allocation:{kind:'wire',role:'terminal',frameBytes:400,rows:value.features.length}});ticket.finish();ticket.release();
  cache.setOwned(key(suffix,source,chrom),value,ownership,source);ownership.release();return value;
 }
 try{run({cache,key,put,scope});}finally{cache.dispose();assert.deepEqual(scope.ledger.diagnostics().used,zero);scope.ledger.dispose();}
}
const request={sourceKey:'source',assembly:'hg38',chrom:'chr1',kind:'genes',start:2048,end:4096};
test('covering lookup borrows only original registered same-source raw body and keeps independent physical hold',()=>fixture(({cache,key,put,scope})=>{
 const original=put('0:8192'),before=scope.ledger.diagnostics().used.retainedBytes;
 assert.equal(cache.coveringKey(request),key('0:8192'));assert.equal(scope.ledger.diagnostics().used.retainedBytes,before);
 assert.equal(cache.get(key('0:8192')),original);const held=cache.forkOwnership(key('0:8192'));cache.clear();assert.equal(scope.ledger.diagnostics().used.retainedBytes,before);held.release();assert.deepEqual(scope.ledger.diagnostics().used,zero);
}));
test('other chromosome/source/declared version cannot reuse old locus backing',()=>fixture(({cache,put})=>{
 put('0:8192');assert.equal(cache.coveringKey({...request,chrom:'chr2'}),null);assert.equal(cache.coveringKey({...request,sourceKey:'source-neighbor'}),null);assert.equal(cache.coveringKey({...request,sourceVersion:'v2'}),null);
}));
test('a caller clone with a genuine pin is not a registered raw producer',()=>fixture(({cache,put,key})=>{
 const original=put('original'),held=cache.forkOwnership(key('original'));
 cache.setOwned(key('clone'),Object.freeze({...original}),held,'source');held.release();cache.delete(key('original'));
 assert.equal(cache.coveringKey(request),null,'matching source/version/fields cannot register a copied payload');
}));
test('signals, unsupported gene formats and absent or contradictory locus anchors cannot cross tile resolutions',()=>{
 for(const patch of [{kind:'signal',type:'bigWig'},{type:'bedGraph'},{chrom:'chr2'},{start:3000},{features:Object.freeze([]),completeness:Object.freeze({complete:true,returned:0})},{features:Object.freeze([Object.freeze({start:3000,end:3001,anchor:Object.freeze({assembly:'hg38',contig:'chr2',coordinateDomain:'reference',start0:3000,end0:3001})})])}])fixture(({cache,put})=>{put('0:8192',patch);assert.equal(cache.coveringKey(request),null);});
 fixture(({cache,put})=>{put('0:8192');assert.equal(cache.coveringKey({...request,kind:'signal'}),null);assert.equal(cache.coveringKey({...request,assembly:'mm39'}),null);});
});
test('partial, unverified, coverage gaps and conflicting complete versions remain unavailable',()=>{
 for(const patch of [{truncated:true},{completeness:Object.freeze({complete:false,returned:0})},{versionStatus:'unverified'},{retrievals:Object.freeze([Object.freeze({start:0,end:2500,sourceVersion:'v1'}),Object.freeze({start:3000,end:8192,sourceVersion:'v1'})])}])fixture(({cache,put})=>{put('0:8192',patch);assert.equal(cache.coveringKey(request),null);});
 fixture(({cache,put,key})=>{put('v1');put('v2',{sourceVersion:'v2',sourceVersions:Object.freeze(['v2']),retrievals:Object.freeze([Object.freeze({start:0,end:8192,sourceVersion:'v2'})])});assert.equal(cache.coveringKey(request),null);assert.equal(cache.coveringKey({...request,sourceVersion:'v1'}),key('v1'));});
});
