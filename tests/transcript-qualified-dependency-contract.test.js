import test from 'node:test';
import assert from 'node:assert/strict';
import * as reference from '../shared/transcript-reference.js';
import {transcriptSelectionKey} from '../shared/transcript-selection.js';
import {createReferenceSequenceStore,readReferenceSequenceCoverage} from '../shared/reference-sequence-store.js';
const source={provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},state={genome:'hg38',chrom:'chr1',start:20,reference:'N'.repeat(20)},models=[{id:'chosen',genome:'hg38',chrom:'chr1',strand:'+',exons:[{start:0,end:30},{start:40,end:60}],cdsStart:0,cdsEnd:60}];
async function fixture(run,{versions=['v1','v1'],bases='NRYA',pin=null,storeChrom='chr1',storeSource,partial=false}={}){
 let live=true,index=0;const stores=[],leases=[],plan=reference.transcriptDependencyPlan(models,state,{selectedModelKey:transcriptSelectionKey(models[0])}),expectedSource={...source,version:pin},segments=[];
 try{for(const part of plan.parts){const version=versions[index++],store=createReferenceSequenceStore({actorId:'actor',sessionToken:{},isCurrent:()=>live,request:async query=>({genome:query.source.assembly,chrom:query.chrom,start:query.start,end:query.end,sequence:Array.from({length:query.end-query.start},(_,i)=>bases[(i+query.start)%bases.length]).join(''),source:'UCSC',hubUrl:query.source.hubUrl,sourceVersion:version})});stores.push(store);const query={source:storeSource??expectedSource,chrom:storeChrom,start:part.start,end:part.end};const lease=store.acquire({...query,...(partial?{end:part.start+1}:{}),consumerId:'fixture',generation:{},purpose:'transcript-flank'});leases.push(lease);assert.equal((await lease.ready).status,'ready','actual producer coverage positive before new qualification');const snapshot=partial?store.coverage(query):lease.coverage();assert.ok(readReferenceSequenceCoverage(snapshot,{actorId:'actor',genome:query.source.assembly,chrom:storeChrom}));segments.push(snapshot);}
 await run({plan,segments,options:{plan,segments,actorId:'actor',source:expectedSource,isCurrent:()=>live},retire:()=>{live=false;}});
 }finally{for(const lease of leases)lease.release();for(const store of stores)store.dispose();}
}
test('qualified dependency API requires actual branded coverage then preserves exact original five-field ordered IUPAC science',()=>fixture(async f=>{
 assert.equal(typeof reference.qualifyTranscriptDependencySegments,'function');const value=reference.qualifyTranscriptDependencySegments(f.options),plain=f.segments.map(row=>({genome:'hg38',chrom:row.chrom,start:row.start,end:row.end,sequence:row.sequence}));assert.deepEqual(value.segments,reference.reconstructTranscriptDependencySegments(f.plan,plain));assert.equal(value.sourceVersion,'v1');assert.equal(value.versionStatus,'verified');assert.equal(value.isCurrent(),true);assert.ok(value.segments.every(row=>Object.keys(row).sort().join(',')==='chrom,end,genome,sequence,start'));f.retire();assert.equal(value.isCurrent(),false);
}));
test('unknown and mixed known/unknown segment versions stay unverified without losing genuine N',async()=>{
 for(const versions of [[null,null],['v1',null]])await fixture(async f=>{assert.equal(typeof reference.qualifyTranscriptDependencySegments,'function');const value=reference.qualifyTranscriptDependencySegments(f.options);assert.equal(value.versionStatus,'unverified');assert.equal(value.sourceVersion,null);assert.ok(value.segments.some(row=>row.sequence.includes('N')));},{versions});
});
test('known version conflicts across formerly one scientific query are rejected before reconstruction',()=>fixture(async f=>{
 assert.equal(typeof reference.qualifyTranscriptDependencySegments,'function');assert.throws(()=>reference.qualifyTranscriptDependencySegments(f.options),/version|conflict/i);
},{versions:['v1','v2']}));
test('clone plain wrong-actor wrong-source and missing partition cannot launder ready authority',()=>fixture(async f=>{
 assert.equal(typeof reference.qualifyTranscriptDependencySegments,'function');for(const patch of [{segments:structuredClone(f.segments)},{segments:f.segments.map(row=>({...row}))},{actorId:'other'},{source:{...source,assembly:'mm39'}},{source:{...source,version:'v2'}},{segments:f.segments.slice(1)},{isCurrent:()=>false}])assert.throws(()=>reference.qualifyTranscriptDependencySegments({...f.options,...patch}),/authority|coverage|source|current|partition|version|retired/i);assert.equal(reference.qualifyTranscriptDependencySegments(f.options).isCurrent(),true);
}));
test('actual branded wrong contig hub and gap coverage plus provider mismatch cannot reconstruct chosen science',async()=>{
 for(const options of [{storeChrom:'chr2'},{storeSource:{...source,hubUrl:'https://example.test/hub.txt'}},{partial:true}])await fixture(async f=>assert.throws(()=>reference.qualifyTranscriptDependencySegments(f.options),/coverage|authority|source|partition/i),options);
 await fixture(async f=>assert.throws(()=>reference.qualifyTranscriptDependencySegments({...f.options,source:{...source,provider:'other'}}),/source|authority/i));
});
test('pinned unknown and invalid IUPAC fail actual source production instead of becoming qualified coverage',async()=>{
 for(const [pin,sequence]of [['v1','N'.repeat(4)],[null,'X'.repeat(4)]]){const store=createReferenceSequenceStore({actorId:'actor',sessionToken:{},request:async query=>({genome:'hg38',chrom:'chr1',start:0,end:4,sequence,source:'UCSC',sourceVersion:null})});let lease;try{lease=store.acquire({source:{...source,version:pin},chrom:'chr1',start:0,end:4,consumerId:'invalid',generation:{},purpose:'transcript-flank'});assert.equal((await lease.ready).status,'failed');assert.equal(readReferenceSequenceCoverage(lease.coverage(),{actorId:'actor',genome:'hg38',chrom:'chr1'}),null);}finally{lease?.release();store.dispose();}}
});
test('retirement during qualification and immediately before dispatch denies authority without changing worker bytes',()=>fixture(async f=>{
 let reads=0;assert.throws(()=>reference.qualifyTranscriptDependencySegments({...f.options,isCurrent:()=>++reads<3}),/retired|current/i);const result=reference.qualifyTranscriptDependencySegments(f.options),before=JSON.stringify(result.segments);f.retire();assert.equal(result.isCurrent(),false);assert.equal(JSON.stringify(result.segments),before);
}));
