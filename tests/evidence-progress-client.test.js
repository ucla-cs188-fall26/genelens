import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchEvidenceProgress} from '../src/evidence-progress-client.js';
const intent={id:'genes',source:'UCSC',sourceTrack:'provider',catalogId:'catalog',assembly:'hg38'},tile={start:0,end:16};
const source={assembly:'hg38',source:'UCSC',hubUrl:null,catalogId:'catalog',sourceTrack:'provider',sample:null,snapshotId:null};
const common={schema:'biolens-evidence-progress/1',streamId:'client',source,chrom:'chr1',...tile,requestedSourceVersion:null};
const page={...common,seq:0,type:'page',page:{...tile,depth:0,features:[],returnedRows:0,truncated:false,sourceVersion:'v1',fetchedAt:'observed',rowProvenance:[]}};
const terminal={...common,seq:1,type:'complete',snapshot:{id:'catalog',features:[],status:'empty',truncated:false,sourceVersion:'v1',sourceVersions:['v1'],versionStatus:'consistent',retrievals:[{...tile,sourceVersion:'v1',fetchedAt:'observed'}],completeness:{complete:true,returned:0}}};
const bytes=frame=>new TextEncoder().encode(JSON.stringify(frame)+'\n');
const response=body=>new Response(body,{headers:{'content-type':'application/x-ndjson','x-biolens-evidence-stream':'client'}});
async function fixture(fetcher,run){const original=globalThis.fetch;globalThis.fetch=fetcher;try{await run(options=>fetchEvidenceProgress({intent,assembly:'hg38',chrom:'chr1',tile,...options}));}finally{globalThis.fetch=original;}}

test('client preserves exact provider/catalog identity and incomplete original root without JSON fallback',()=>fixture(async(url,options)=>{
 const parsed=new URL(url,'http://test');assert.equal(parsed.searchParams.get('id'),'catalog');assert.equal(parsed.searchParams.get('delivery'),'progressive');assert.equal(options.signal.aborted,false);
 return response(bytes(page));
},async acquire=>{const roots=[],result=await acquire({signal:new AbortController().signal,onRoot:root=>roots.push(root)});assert.equal(roots.length,1);assert.equal(result.status,'partial');assert.equal(result.completeness.complete,false);assert.deepEqual(result.features,[]);}));

test('only physical fetch/body read failures carry transport retry classification',async()=>{
 await fixture(async()=>{throw TypeError('network');},async acquire=>{await assert.rejects(acquire({}),error=>error.transportFailure===true);});
 await fixture(async()=>response('not JSON\n'),async acquire=>{await assert.rejects(acquire({}),error=>error.transportFailure!==true);});
 let step=0;await fixture(async()=>({ok:true,headers:response('').headers,body:{getReader:()=>({read:async()=>{if(step++===0)return {value:bytes(page),done:false};throw TypeError('native read failed');},cancel:async()=>{},releaseLock(){}})}}),async acquire=>{let roots=0;await assert.rejects(acquire({onRoot:()=>roots++}),error=>error.transportFailure===true);assert.equal(roots,1);});
});

test('pinned root mismatch never publishes or launders through incomplete fallback',()=>fixture(async()=>response(bytes({...page,page:{...page.page,sourceVersion:'v2'}})),async acquire=>{
 let roots=0;await assert.rejects(acquire({intent:{...intent,sourceVersion:'v1'},onRoot:()=>roots++}),error=>error.transportFailure!==true);assert.equal(roots,0);
}));

test('held stream retirement cancels actual reader and does not publish terminal',async()=>{
 let stream,cancelled=0,current=true,roots=0;const body=new ReadableStream({start(controller){stream=controller;controller.enqueue(bytes(page));},cancel(){cancelled++;}});
 await fixture(async()=>response(body),async acquire=>{const controller=new AbortController(),pending=acquire({signal:controller.signal,isCurrent:()=>current,onRoot:()=>roots++});for(let i=0;i<40&&!roots;i++)await Promise.resolve();assert.equal(roots,1);current=false;controller.abort();await assert.rejects(pending,{name:'AbortError'});assert.equal(cancelled,1);assert.equal(body.locked,false);});
});

test('valid clean EOF terminal preserves exact empty result and independently verified caller pin',()=>fixture(async()=>response(new ReadableStream({start(controller){controller.enqueue(bytes(page));controller.enqueue(bytes(terminal));controller.close();}})),async acquire=>{const result=await acquire({intent:{...intent,sourceVersion:'v1'}});assert.equal(result.status,'empty');assert.equal(result.completeness.complete,true);assert.deepEqual(result.retrievals,terminal.snapshot.retrievals);}));

test('root publication retains raw mapping loss and unknown version provenance before terminal',()=>fixture(async()=>response(bytes({...page,page:{...page.page,returnedRows:3,mappingIncomplete:true,sourceVersion:null}})),async acquire=>{
 let root;const result=await acquire({onRoot:value=>root=value});assert.equal(root.completeness.returned,3);assert.equal(root.completeness.invalidRows,3);assert.equal(root.completeness.mappingIncomplete,true);assert.equal(root.versionStatus,'unverified');assert.deepEqual(root.sourceVersions,[]);assert.deepEqual(root.retrievals,[{...tile,sourceVersion:null,fetchedAt:'observed'}]);assert.equal(result.status,'partial');assert.equal(result.completeness.complete,false);
 assert.deepEqual(result.retrievals,root.retrievals);assert.equal(result.versionStatus,root.versionStatus);assert.deepEqual(result.sourceVersions,root.sourceVersions);assert.equal(result.fetchedAt,root.fetchedAt);assert.equal(result.mappingIncomplete,true);assert.deepEqual(result.completeness,root.completeness);
}));

test('HTTP refusal cleanup cannot await a hostile body cancellation promise',()=>fixture(async()=>({ok:false,status:503,headers:new Headers(),body:{cancel:()=>new Promise(()=>{})}}),async acquire=>{await assert.rejects(acquire({}),error=>error.status===503); }));

test('late fetch response after owner retirement cancels unconsumed body without publication',async()=>{
 let resolveFetch,current=true,cancelled=0,roots=0;const body=new ReadableStream({cancel(){cancelled++;}});
 await fixture(()=>new Promise(resolve=>resolveFetch=resolve),async acquire=>{const pending=acquire({isCurrent:()=>current,onRoot:()=>roots++});current=false;resolveFetch(response(body));await assert.rejects(pending,{name:'AbortError'});assert.equal(cancelled,1);assert.equal(roots,0);assert.equal(body.locked,false);});
});

for(const version of ['v1',null])test(`sanitized incomplete terminal preserves original ${version??'unknown'} root ledger and raw mapping loss`,()=>fixture(async()=>response(new ReadableStream({start(controller){controller.enqueue(bytes({...page,page:{...page.page,sourceVersion:version,returnedRows:2,mappingIncomplete:true}}));controller.enqueue(bytes({...common,seq:1,type:'incomplete',lastPageSeq:0,error:{code:'COMPLETION_FAILED',message:'Completion unavailable.'}}));controller.close();}})),async acquire=>{
 let root;const result=await acquire({onRoot:value=>root=value});
 for(const key of ['features','rowProvenance','sourceVersion','sourceVersions','versionStatus','retrievals','fetchedAt','returnedRows','mappingIncomplete','completeness'])assert.deepEqual(result[key],root[key],key);
 assert.equal(result.status,'partial');assert.equal(result.completionError,'Completion unavailable.');assert.equal(result.completeness.returned,2);assert.equal(result.completeness.invalidRows,2);
}));
