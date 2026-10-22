import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeEvidence,recordFingerprint} from '../shared/evidence.js';
import {completeEvidence} from '../server/evidence-completion.js';
const moduleURL=new URL('../shared/evidence-progress-wire.js',import.meta.url),encoder=new TextEncoder();
const expected={source:{assembly:'hg38',source:'UCSC',hubUrl:null,catalogId:'ncbiRefSeqCurated',sourceTrack:'ncbiRefSeqCurated',sample:null,snapshotId:null},chrom:'chr1',start:0,end:16,requestedSourceVersion:null};
const origin={start:0,end:16,sourceVersion:'v1',fetchedAt:'2026-10-22T00:00:00.000Z'},feature={id:'original',start:1,end:9,name:'Observed 🧬',details:{chromStart:1,chromEnd:9,name:'Observed 🧬',strand:'+'},strand:'+',anchor:{kind:'interval',assembly:'hg38',contig:'chr1',start0:1,end0:9,coordinateDomain:'reference',revision:'v1',strand:'+',sample:null},provenance:{source:'UCSC',track:expected.source.sourceTrack,sample:null,sourceVersion:origin.sourceVersion,fetchedAt:origin.fetchedAt,retrievals:[origin]}},features=[feature];
const common={schema:'biolens-evidence-progress/1',streamId:'stream-fixture',...expected};
const page=(seq=0,patch={})=>({...common,seq,type:'page',page:{start:0,end:16,depth:0,features,returnedRows:features.length,truncated:false,sourceVersion:'v1',fetchedAt:origin.fetchedAt,rowProvenance:features.map(()=>origin),...patch}});
const complete=(seq=1,rows=features)=>({...common,seq,type:'complete',snapshot:{id:'ncbiRefSeqCurated',features:rows,status:rows.length?'ready':'empty',truncated:false,sourceVersion:'v1',sourceVersions:['v1'],versionStatus:'consistent',retrievals:[origin],completeness:{complete:true,returned:rows.length}}});
const incomplete=(seq=1)=>({...common,seq,type:'incomplete',lastPageSeq:seq-1,error:{code:'COMPLETION_FAILED',message:'Controlled child failure'}});
function response(chunks,{cancel=()=>{}}={}){return new Response(new ReadableStream({start(controller){for(const chunk of chunks)controller.enqueue(chunk);controller.close();},cancel}),{headers:{'content-type':'application/x-ndjson','x-biolens-evidence-stream':'stream-fixture'}});}
const raw=frames=>encoder.encode(frames.map(frame=>JSON.stringify(frame)).join('\n')+'\n');
const library=()=>import(moduleURL);

test('finite wire constants, exact UTF8 framing and actual Response reader preserve full original rows/provenance',async()=>{
 const {EVIDENCE_PROGRESS_LIMITS:limits,encodeEvidenceFrame,readEvidenceProgress}=await library();assert.deepEqual(limits,{maxFrameBytes:8*1024*1024,maxTotalBytes:32*1024*1024,terminalReserveBytes:64*1024,maxPageFrames:7,maxRowsPerPage:5000,maxObservedRows:35000,maxFinalRows:20000});
 const bytes=encodeEvidenceFrame(page());assert.ok(bytes instanceof Uint8Array);assert.equal(bytes.at(-1),10);const all=raw([page(),complete()]),chunks=Array.from(all,byte=>Uint8Array.of(byte)),pages=[];
 const result=await readEvidenceProgress(response(chunks),{expected,onPage:value=>pages.push(value),isCurrent:()=>true});assert.equal(result.status,'complete');assert.deepEqual(result.snapshot.features,features);assert.deepEqual(pages[0].features,features);assert.deepEqual(pages[0].rowProvenance,[origin]);assert.equal(result.snapshot.versionStatus,'consistent');assert.throws(()=>{pages[0].features[0].name='changed';},TypeError);
});
test('initial capped page publishes before held completion; explicit terminal error retains exact partial and remains incomplete',async()=>{
 const {readEvidenceProgress}=await library();let streamController,finished=false;const pages=[],body=new ReadableStream({start(controller){streamController=controller;controller.enqueue(raw([page(0,{truncated:true})]));}}),res=new Response(body,{headers:{'content-type':'application/x-ndjson','x-biolens-evidence-stream':'stream-fixture'}});
 const pending=readEvidenceProgress(res,{expected,onPage:value=>pages.push(value),isCurrent:()=>true}).finally(()=>finished=true);for(let turn=0;turn<30&&!pages.length;turn++)await Promise.resolve();assert.equal(pages.length,1);assert.equal(finished,false);assert.equal(pages[0].truncated,true);streamController.enqueue(raw([incomplete()]));streamController.close();const result=await pending;assert.equal(result.status,'incomplete');assert.deepEqual(result.snapshot.features,features);assert.equal(result.snapshot.completeness.complete,false);assert.match(result.error.message,/Controlled child failure/);assert.equal(body.locked,false);
});
test('malformed or mismatched later frames preserve partial but never become ready',async()=>{
 const {readEvidenceProgress}=await library();const first=raw([page()]);
 for(const tail of [raw([{...complete(),chrom:'chr2'}]),raw([{...complete(),source:{...expected.source,hubUrl:'https://example.org/other'}}]),raw([{...complete(),end:17}]),raw([{...complete(),seq:2}]),raw([complete(),complete(2)]),encoder.encode(JSON.stringify(incomplete())),encoder.encode(JSON.stringify(incomplete()).replace('"seq":1','"seq":1,"seq":1')+'\n'),Uint8Array.of(255,10)]){
  const result=await readEvidenceProgress(response([first,tail]),{expected,onPage(){},isCurrent:()=>true});assert.equal(result.status,'incomplete');assert.equal(result.snapshot.completeness.complete,false);assert.deepEqual(result.snapshot.features,features);
 }
});
test('frame, total, observed/final row and page bounds are enforced independently; caller cannot increase limits',async()=>{
 const {readEvidenceProgress,encodeEvidenceFrame,EVIDENCE_PROGRESS_LIMITS:limits}=await library();
 await assert.rejects(readEvidenceProgress(response([]),{expected,limits:{maxFrameBytes:limits.maxFrameBytes+1}}),/limit|bound/i);
 assert.throws(()=>encodeEvidenceFrame(page(0,{features:[{...feature,name:'x'.repeat(2048)}]}),{limits:{maxFrameBytes:1024}}),/frame|byte|bound/i);
 await assert.rejects(readEvidenceProgress(response([new Uint8Array(2049).fill(65)]),{expected,limits:{maxFrameBytes:2048}}),/frame|byte|bound/i);
 for(const [frames,bound]of [[[page(0,{features:[feature,{...feature,id:'second'}],returnedRows:2,rowProvenance:[origin,origin]}),complete()],{maxRowsPerPage:1}],[[page(),page(1)],{maxPageFrames:1}],[[page(),page(1)],{maxObservedRows:1}],[[page(0,{features:[feature,{...feature,id:'second'}],returnedRows:2,rowProvenance:[origin,origin]}),complete(1,[feature,{...feature,id:'second'}])],{maxFinalRows:1}],[[page(0,{truncated:true}),incomplete()],{maxTotalBytes:raw([page(0,{truncated:true})]).length+10}]]){
  let result;try{result=await readEvidenceProgress(response([raw(frames)]),{expected,limits:bound,isCurrent:()=>true});}catch(error){assert.match(error.message,/row|page|byte|bound|frame|limit/i);continue;}assert.equal(result.status,'incomplete');assert.equal(result.snapshot.completeness.complete,false);
 }
});
test('terminal complete cannot certify capped root without gap-free compatible child coverage',async()=>{
 const {readEvidenceProgress}=await library();for(const frames of [[page(0,{truncated:true}),complete()],[page(0,{truncated:true}),page(1,{start:0,end:8,depth:1}),complete(2)],[page(0,{truncated:true}),page(1,{start:0,end:8,depth:1}),page(2,{start:8,end:16,depth:1,sourceVersion:'v2'}),complete(3)]]){
  const result=await readEvidenceProgress(response([raw(frames)]),{expected,isCurrent:()=>true});assert.equal(result.status,'incomplete');assert.equal(result.snapshot.completeness.complete,false);
 }
});
test('native AbortSignal cancels held stream and held onPage backpressure, releases reader lock and suppresses retired publication',async()=>{
 const {readEvidenceProgress}=await library();for(const holdPage of [false,true]){const controller=new AbortController();let cancelled=0,release,entered=false;const gate=new Promise(resolve=>release=resolve),body=new ReadableStream({start(stream){if(holdPage)stream.enqueue(raw([page(0,{truncated:true})]));},cancel(){cancelled++;}}),res=new Response(body,{headers:{'content-type':'application/x-ndjson','x-biolens-evidence-stream':'stream-fixture'}}),pending=readEvidenceProgress(res,{expected,signal:controller.signal,isCurrent:()=>true,onPage:()=>{entered=true;return gate;}});for(let turn=0;turn<30&&holdPage&&!entered;turn++)await Promise.resolve();if(holdPage)assert.equal(entered,true);controller.abort();try{await assert.rejects(pending,{name:'AbortError'});assert.equal(cancelled,1);assert.equal(body.locked,false);}finally{release();}}
});
test('current generation predicate prevents late same-identity completion after ownership retirement',async()=>{
 const {readEvidenceProgress}=await library();let current=true,streamController,pages=0;const body=new ReadableStream({start(controller){streamController=controller;controller.enqueue(raw([page()]));}}),res=new Response(body,{headers:{'content-type':'application/x-ndjson','x-biolens-evidence-stream':'stream-fixture'}}),pending=readEvidenceProgress(res,{expected,isCurrent:()=>current,onPage:()=>pages++});for(let turn=0;turn<30&&!pages;turn++)await Promise.resolve();assert.equal(pages,1);current=false;streamController.enqueue(raw([complete()]));streamController.close();await assert.rejects(pending,{name:'AbortError'});assert.equal(pages,1);assert.equal(body.locked,false);
});
test('compatible capped-root children complete with original duplicate occurrence and combined retrieval provenance',async()=>{
 const {readEvidenceProgress}=await library(),left={...origin,start:0,end:8,fetchedAt:'2026-10-22T00:00:01.000Z'},right={...origin,start:8,end:16,fetchedAt:'2026-10-22T00:00:02.000Z'},withOrigin=(id,provenance)=>({...feature,id,provenance:{...feature.provenance,fetchedAt:provenance.fetchedAt,retrievals:[provenance]}}),a=withOrigin('occurrence-0',left),b=withOrigin('occurrence-1',left),r=withOrigin('occurrence-0',right),merged={...a,provenance:{...a.provenance,retrievals:[left,right]}};
 const frames=[page(0,{truncated:true}),page(1,{start:0,end:8,depth:1,fetchedAt:left.fetchedAt,features:[a,b],returnedRows:2,rowProvenance:[left,left]}),page(2,{start:8,end:16,depth:1,fetchedAt:right.fetchedAt,features:[r],returnedRows:1,rowProvenance:[right]}),{...complete(3,[merged,b]),snapshot:{...complete(3,[merged,b]).snapshot,retrievals:[origin,left,right]}}];
 const result=await readEvidenceProgress(response([raw(frames)]),{expected,isCurrent:()=>true});assert.equal(result.status,'complete');assert.deepEqual(result.snapshot.features,[merged,b]);assert.deepEqual(result.snapshot.features[0].provenance.retrievals,[left,right]);assert.equal(result.snapshot.features.length,2);
 const forged=structuredClone(frames);forged.at(-1).snapshot.features[0].name='Unobserved terminal row';const refused=await readEvidenceProgress(response([raw(forged)]),{expected,isCurrent:()=>true});assert.equal(refused.status,'incomplete');assert.deepEqual(refused.snapshot.features,features);
});
test('initial schema/header/content type/stream and pinned-version mismatches are refused before publication',async()=>{
 const {readEvidenceProgress}=await library();for(const frame of [{...page(),schema:'other'},{...page(),streamId:'other'},{...page(0,{sourceVersion:'v2'}),requestedSourceVersion:'v1'}])await assert.rejects(readEvidenceProgress(response([raw([frame])]),{expected:{...expected,requestedSourceVersion:frame.page?.sourceVersion==='v2'?'v1':null},isCurrent:()=>true}),/schema|stream|version|source/i);
 for(const headers of [{'content-type':'application/json','x-biolens-evidence-stream':'stream-fixture'},{'content-type':'application/x-ndjson'}])await assert.rejects(readEvidenceProgress(new Response(raw([page(),complete()]),{headers}),{expected,isCurrent:()=>true}),/header|type|stream/i);
 await assert.rejects(readEvidenceProgress(response([encoder.encode(JSON.stringify(page()).replace('"seq":0','"seq":0,"seq":0')+'\n')]),{expected,isCurrent:()=>true}),/duplicate/i);
});
test('synchronous onPage abort observes deferred rejecting sink and cleans reader without unhandled rejection',async()=>{
 const {readEvidenceProgress}=await library(),controller=new AbortController(),unhandled=[];let rejectSink;const sink=new Promise((_resolve,reject)=>rejectSink=reject),listen=error=>unhandled.push(error);process.on('unhandledRejection',listen);const res=response([raw([page()])]);
 try{await assert.rejects(readEvidenceProgress(res,{expected,signal:controller.signal,isCurrent:()=>true,onPage:()=>{controller.abort();return sink;}}),{name:'AbortError'});rejectSink(Error('Late controlled sink rejection'));await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(unhandled,[]);assert.equal(res.body.locked,false);}finally{process.removeListener('unhandledRejection',listen);}
});

test('bounds and provenance refusals have otherwise compatible pages; duplicate multiplicity is not collapsed',async()=>{
 const {readEvidenceProgress,encodeEvidenceFrame}=await library(),left={...origin,end:8},right={...origin,start:8},withOrigin=o=>({...feature,provenance:{...feature.provenance,fetchedAt:o.fetchedAt,retrievals:[o]}}),a=withOrigin(left),b=withOrigin(right),merged={...a,provenance:{...a.provenance,retrievals:[left,right]}};
 const root=page(0,{truncated:true}),child=page(1,{start:0,end:8,depth:1,features:[a,a],returnedRows:2,rowProvenance:[left,left]}),other=page(2,{start:8,end:16,depth:1,features:[b],returnedRows:1,rowProvenance:[right]}),terminal={...complete(3,[merged,a]),snapshot:{...complete(3,[merged,a]).snapshot,retrievals:[origin,left,right]}};
 const good=await readEvidenceProgress(response([raw([root,child,other,terminal])]),{expected});assert.equal(good.status,'complete');assert.equal(good.snapshot.features.length,2);assert.equal(good.snapshot.features[0].id,good.snapshot.features[1].id);assert.deepEqual(good.snapshot.features[1].provenance.retrievals,[left]);
 const observed=await readEvidenceProgress(response([raw([root,child])]),{expected,limits:{maxObservedRows:2}});assert.match(observed.error.message,/observed row bound/);
 const pageBound=await readEvidenceProgress(response([raw([root,child])]),{expected,limits:{maxPageFrames:1}});assert.match(pageBound.error.message,/page limit/);
 for(const mutate of [frames=>{frames[3].snapshot.retrievals=[];},frames=>{frames[1].page.rowProvenance[0].end=7;},frames=>{frames[0].page.truncated=false;},frames=>{frames[2].page.sourceVersion='v2';frames[2].page.rowProvenance[0].sourceVersion='v2';},frames=>{frames[1].page.features[0].provenance.retrievals=[];}]){
  const frames=structuredClone([root,child,other,terminal]);mutate(frames);const refused=await readEvidenceProgress(response([raw(frames)]),{expected});assert.equal(refused.status,'incomplete');assert.deepEqual(refused.snapshot.features,features);
 }
 const sparse=[];sparse.length=0xffffffff;assert.throws(()=>encodeEvidenceFrame({...common,seq:0,type:'page',page:sparse},{limits:{maxFrameBytes:1024}}),/member bound/);
 const accessor={};Object.defineProperty(accessor,'secret',{enumerable:true,get(){throw Error('Getter must not run');}});assert.throws(()=>encodeEvidenceFrame({...common,seq:0,type:'page',page:accessor}),/Accessor/);
});

for(const forgedTail of [false,true])test(`mutable caller authority cannot ${forgedTail?'redefine':'invalidate'} a held stream admission`,async()=>{
 const {readEvidenceProgress}=await library(),authority=structuredClone(expected);let controller,observed=false;
 const body=new ReadableStream({start(value){controller=value;value.enqueue(raw([page()]));}}),res=new Response(body,{headers:{'content-type':'application/x-ndjson','x-biolens-evidence-stream':'stream-fixture'}}),pending=readEvidenceProgress(res,{expected:authority,onPage:()=>{observed=true;}});
 for(let turn=0;turn<30&&!observed;turn++)await Promise.resolve();assert.equal(observed,true);
 authority.chrom='chr2';authority.source.catalogId='replacement';authority.source.sourceTrack='replacement';
 controller.enqueue(raw([forgedTail?{...complete(),chrom:authority.chrom,source:authority.source}:complete()]));controller.close();
 const result=await pending;assert.equal(result.status,forgedTail?'incomplete':'complete');assert.deepEqual(result.snapshot.features,features);assert.equal(body.locked,false);
});

for(const suppliedVersion of ['v1',null,'mixed'])test(`actual completeEvidence→normalizeEvidence pages admit canonical ${suppliedVersion??'unknown'} feature provenance without invented query-bound fields`,async()=>{
 const {readEvidenceProgress}=await library(),frames=[],row={chromStart:1,chromEnd:10,name:'Canonical spanning evidence',strand:'+'},finalVersion=suppliedVersion==='mixed'?null:suppliedVersion;
 // Mirrors server/genome.js: normalize with each actual row origin, retain
 // producer provenance, add only the actual completion retrieval list.
 const map=completed=>{const occurrences=new Map();return completed.rows.map((record,index)=>{const key=recordFingerprint(record),occurrence=occurrences.get(key)||0;occurrences.set(key,occurrence+1);const origin=completed.rowProvenance[index],feature=normalizeEvidence(record,{assembly:expected.source.assembly,chrom:expected.chrom,track:expected.source.sourceTrack,family:'interval',sourceVersion:origin.sourceVersion,fetchedAt:origin.fetchedAt},occurrence);return {...feature,provenance:{...feature.provenance,retrievals:origin.retrievals}};});};
 const completed=await completeEvidence(0,16,async(start,end)=>({rows:[row],truncated:end-start===16,sourceVersion:suppliedVersion==='mixed'?(start===8?'v1':null):suppliedVersion,fetchedAt:`observed-${start}-${end}`}),0,{onProgress:(page,scope)=>{frames.push({...common,seq:frames.length,type:'page',page:{start:scope.start,end:scope.end,depth:scope.depth,features:map(page),returnedRows:page.rows.length,truncated:page.truncated,sourceVersion:page.sourceVersion,fetchedAt:page.fetchedAt,rowProvenance:page.rowProvenance}});}});
 const rows=map(completed);assert.equal(Object.hasOwn(rows[0].provenance,'start'),false);assert.equal(Object.hasOwn(rows[0].provenance,'end'),false);assert.equal(rows[0].provenance.sourceVersion,finalVersion??'not supplied');assert.equal(rows[0].provenance.source,'UCSC');assert.equal(rows[0].provenance.track,expected.source.sourceTrack);
 frames.push({...common,seq:frames.length,type:'complete',snapshot:{id:expected.source.sourceTrack,features:rows,status:'ready',truncated:false,sourceVersion:completed.sourceVersion,sourceVersions:completed.sourceVersions,versionStatus:completed.versionStatus,retrievals:completed.retrievals,completeness:{complete:true,returned:rows.length}}});
 const result=await readEvidenceProgress(response([raw(frames)]),{expected});assert.equal(result.status,'complete');assert.deepEqual(result.snapshot.features,rows);assert.equal(result.snapshot.versionStatus,finalVersion?'consistent':'unverified');assert.equal(result.snapshot.sourceVersion,finalVersion);assert.deepEqual(result.snapshot.retrievals,completed.retrievals);
 for(const change of [feature=>{feature.name='Biologically different normalized record';},feature=>{feature.geometry='gene';},feature=>{feature.details.name='Different original raw record';}]){
  const different=structuredClone(frames);change(different[2].page.features[0]);const refused=await readEvidenceProgress(response([raw(different)]),{expected});assert.equal(refused.status,'incomplete');assert.match(refused.error.message,/normalized rows|Terminal features/);
 }
 for(const change of [feature=>{feature.anchor.assembly='hg19';},feature=>{feature.anchor.contig='chr2';},feature=>{feature.anchor.start0++;},feature=>{feature.anchor.end0++;},feature=>{feature.anchor.coordinateDomain='project';},feature=>{feature.anchor.revision='unobserved-version';},feature=>{feature.anchor.strand='-';},feature=>{feature.anchor.sample='wrong-sample';},feature=>{feature.provenance.source='private-other-source';},feature=>{feature.provenance.track='different-track';},feature=>{feature.provenance.sample='wrong-sample';}]){
  const forged=structuredClone(frames);change(forged[0].page.features[0]);let publications=0;await assert.rejects(readEvidenceProgress(response([raw(forged)]),{expected,onPage:()=>publications++}),/anchor|provenance/i);assert.equal(publications,0);
 }
});

test('actual hub normalization retains catalog record identity separately from provider sourceTrack',async()=>{
 const {readEvidenceProgress}=await library(),source={...expected.source,hubUrl:'https://example.org/declared-hub.txt',catalogId:'hub-0123456789ab.providerTrack',sourceTrack:'providerTrack'},request={...expected,source},base={...common,...request};
 const completed=await completeEvidence(0,16,async()=>({rows:[{chromStart:1,chromEnd:9,name:'Declared hub evidence',strand:'+'}],truncated:false,sourceVersion:'v1',fetchedAt:origin.fetchedAt}));
 const normalized=normalizeEvidence(completed.rows[0],{assembly:source.assembly,chrom:request.chrom,track:source.catalogId,family:'interval',sourceVersion:completed.sourceVersion,fetchedAt:completed.fetchedAt}),feature={...normalized,provenance:{...normalized.provenance,retrievals:completed.rowProvenance[0].retrievals}};
 assert.equal(feature.provenance.track,source.catalogId);assert.notEqual(feature.provenance.track,source.sourceTrack);
 const frames=[{...base,seq:0,type:'page',page:{start:0,end:16,depth:0,features:[feature],returnedRows:1,truncated:false,sourceVersion:completed.sourceVersion,fetchedAt:completed.fetchedAt,rowProvenance:completed.rowProvenance}},{...base,seq:1,type:'complete',snapshot:{...terminalForHub()}}];
 function terminalForHub(){return {id:source.catalogId,features:[feature],status:'ready',truncated:false,sourceVersion:completed.sourceVersion,sourceVersions:completed.sourceVersions,versionStatus:completed.versionStatus,retrievals:completed.retrievals,completeness:{complete:true,returned:1}};}
 const result=await readEvidenceProgress(response([raw(frames)]),{expected:request});assert.equal(result.status,'complete');assert.deepEqual(result.snapshot.features,[feature]);
 const forged=structuredClone(frames);forged[0].page.features[0].provenance.track=source.sourceTrack;await assert.rejects(readEvidenceProgress(response([raw(forged)]),{expected:request}),/provenance/i);
});

for(const literal of ['1e999','-1e999'])test(`raw numeric overflow ${literal} is refused before any page publication`,async()=>{
 const {readEvidenceProgress}=await library(),first=page(0,{features:[{...feature,details:{...feature.details,numeric:0}}]});let publications=0;
 // Raw provider bytes bypass the encoder, which already rejects Infinity.
 const bytes=encoder.encode(JSON.stringify(first).replace('"numeric":0','"numeric":'+literal)+'\n');
 await assert.rejects(readEvidenceProgress(response([bytes]),{expected,onPage:()=>publications++}),/finite|numeric/i);assert.equal(publications,0);
});

test('raw nested terminal numeric overflow cannot be admitted by otherwise exact complete snapshot',async()=>{
 const {readEvidenceProgress}=await library();for(const literal of ['1e999','-1e999']){let publications=0;const terminal={...complete(),snapshot:{...complete().snapshot,metadata:{nested:[{numeric:0}]}}},tail=encoder.encode(JSON.stringify(terminal).replace('"numeric":0','"numeric":'+literal)+'\n'),result=await readEvidenceProgress(response([raw([page()]),tail]),{expected,onPage:()=>publications++});assert.equal(publications,1);assert.equal(result.status,'incomplete');assert.match(result.error.message,/finite|numeric/i);assert.deepEqual(result.snapshot.features,features);}
});
