import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readEvidenceProgress} from '../shared/evidence-progress-wire.js';
import {completeEvidence} from '../server/evidence-completion.js';
const moduleURL=new URL('../server/evidence-progress-writer.js',import.meta.url);
const authority={source:{assembly:'hg38',source:'UCSC',hubUrl:null,catalogId:'ncbiRefSeqCurated',sourceTrack:'ncbiRefSeqCurated',sample:null,snapshotId:null},chrom:'chr1',start:0,end:16,requestedSourceVersion:null};
const origin={start:0,end:16,sourceVersion:'v1',fetchedAt:'observed-root'},page={...origin,depth:0,features:[],returnedRows:0,truncated:false,rowProvenance:[]};
const terminal={id:'ncbiRefSeqCurated',features:[],status:'empty',truncated:false,sourceVersion:'v1',sourceVersions:['v1'],versionStatus:'consistent',retrievals:[origin],completeness:{complete:true,returned:0}};
class ResponseProtocol extends EventEmitter{
 constructor(write=()=>true){super();this.headers={};this.chunks=[];this.ends=0;this.writeImpl=write;this.destroyed=false;this.writableEnded=false;}
 setHeader(key,value){this.headers[key.toLowerCase()]=value;}
 write(value){this.chunks.push(Buffer.from(value));return this.writeImpl(value);}
 end(){this.ends++;this.writableEnded=true;this.emit('finish');}
 bytes(){return Buffer.concat(this.chunks);}
}
const library=()=>import(moduleURL);
const options=extra=>({streamId:'writer-fixture',...extra});
const read=res=>readEvidenceProgress(new Response(res.bytes(),{headers:res.headers}),{expected:authority});
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('writer begins only on canonical page, uses actual bounded wire and ends once after exact terminal',async()=>{
 const {createEvidenceProgressWriter}=await library(),res=new ResponseProtocol(),w=createEvidenceProgressWriter(res,options());assert.deepEqual(res.headers,{});assert.equal(res.chunks.length,0);
 await w.page({authority,page});assert.equal(res.headers['content-type'],'application/x-ndjson');assert.equal(res.headers['x-biolens-evidence-stream'],'writer-fixture');assert.equal(res.ends,0);
 await w.complete(terminal);const result=await read(res);assert.equal(result.status,'complete');assert.deepEqual(result.snapshot,terminal);assert.equal(res.ends,1);assert.equal(w.snapshot().terminal,'complete');assert.equal(w.snapshot().bytes,res.bytes().length);
 await assert.rejects(w.complete(terminal),/terminal|closed/i);await assert.rejects(w.page({authority,page}),/terminal|closed/i);assert.equal(res.ends,1);
});

test('false write backpressures page before caller starts next provider; drain removes only owned listeners',async()=>{
 const {createEvidenceProgressWriter}=await library(),res=new ResponseProtocol(()=>false),external=()=>{};res.on('drain',external);const w=createEvidenceProgressWriter(res,options());let settled=false,childStarts=0;
 const pending=w.page({authority,page}).then(()=>{settled=true;childStarts++;});await tick();assert.equal(settled,false);assert.equal(childStarts,0);assert.equal(res.chunks.length,1);
 res.emit('drain');await pending;assert.equal(childStarts,1);assert.deepEqual(res.listeners('drain'),[external]);assert.equal(res.listenerCount('error'),0);assert.equal(res.listenerCount('close'),0);
});

test('abort and response close/error release held drain without end or second write',async()=>{
 const {createEvidenceProgressWriter}=await library();for(const reason of ['abort','close','error']){const signal=new AbortController(),res=new ResponseProtocol(()=>false),w=createEvidenceProgressWriter(res,options({signal:signal.signal})),pending=w.page({authority,page});await tick();
  if(reason==='abort')signal.abort();else res.emit(reason,reason==='error'?Error('controlled transport failure'):undefined);
  await assert.rejects(pending,reason==='abort'?{name:'AbortError'}:/closed|transport|response/i);assert.equal(res.ends,0);assert.equal(res.chunks.length,1);for(const event of ['drain','close','error'])assert.equal(res.listenerCount(event),0);
 }
});

test('writer refuses overlapping calls instead of retaining an unbounded queue and freezes initial authority',async()=>{
 const {createEvidenceProgressWriter}=await library(),res=new ResponseProtocol(()=>false),w=createEvidenceProgressWriter(res,options()),mutable=structuredClone(authority),pending=w.page({authority:mutable,page});await tick();mutable.chrom='chr2';mutable.source.catalogId='other';
 await assert.rejects(w.page({authority:mutable,page}),/concurrent|pending|serial/i);res.emit('drain');await pending;res.writeImpl=()=>true;await w.complete(terminal);assert.equal((await read(res)).status,'complete');assert.equal(res.chunks.length,2);
});

test('finite page/frame/row/total refusals leave reserved budget for explicit incomplete without row dropping',async()=>{
 const {createEvidenceProgressWriter}=await library();for(const limits of [{maxPageFrames:1},{maxObservedRows:1},{maxFrameBytes:1024},{maxTotalBytes:2400,terminalReserveBytes:512}]){
  const res=new ResponseProtocol(),w=createEvidenceProgressWriter(res,options({limits}));await w.page({authority,page:{...page,truncated:true}});
  const over={...page,start:0,end:8,depth:1,returnedRows:limits.maxObservedRows?2:0,mappingIncomplete:!!limits.maxObservedRows,...(limits.maxFrameBytes||limits.maxTotalBytes?{note:'x'.repeat(2500)}:{})};
  await assert.rejects(w.page({authority,page:over}),/limit|bound|byte|page|row/i);const before=res.bytes().length;await w.incomplete(Error('PRIVATE_URL_MUST_NOT_APPEAR'));
  assert.ok(res.bytes().length-before<=512||!limits.terminalReserveBytes);assert.equal((await read(res)).status,'incomplete');assert.equal(res.bytes().includes(Buffer.from('PRIVATE_URL_MUST_NOT_APPEAR')),false);assert.equal(res.ends,1);
 }
});

test('oversized terminal is refused while explicit incomplete fits reserved total and retains original empty partial',async()=>{
 const {createEvidenceProgressWriter}=await library(),res=new ResponseProtocol(),w=createEvidenceProgressWriter(res,options({limits:{maxTotalBytes:2400,terminalReserveBytes:512}}));await w.page({authority,page:{...page,truncated:true}});
 await assert.rejects(w.complete({...terminal,note:'x'.repeat(2500)}),/byte|bound|limit/i);await w.incomplete(Error('controlled oversized terminal'));const result=await read(res);assert.equal(result.status,'incomplete');assert.deepEqual(result.snapshot.features,[]);assert.equal(result.snapshot.completeness.complete,false);assert.ok(res.bytes().length<=2400);
});

test('preaborted/closed response and synchronous write throw are explicit refusals, not delivered terminals',async()=>{
 const {createEvidenceProgressWriter}=await library();for(const reason of ['abort','destroyed','ended','throw']){const signal=new AbortController(),res=new ResponseProtocol(()=>{if(reason==='throw')throw Error('controlled write throw');return true;});if(reason==='abort')signal.abort();if(reason==='destroyed')res.destroyed=true;if(reason==='ended')res.writableEnded=true;const w=createEvidenceProgressWriter(res,options({signal:signal.signal}));await assert.rejects(w.page({authority,page}),reason==='abort'?{name:'AbortError'}:/closed|ended|write|destroyed/i);assert.equal(res.ends,0);assert.notEqual(w.snapshot().terminal,'complete');for(const event of ['drain','close','error'])assert.equal(res.listenerCount(event),0);}
});

test('actual completeEvidence observer cannot start child provider until initial response drain',async()=>{
 const {createEvidenceProgressWriter}=await library(),res=new ResponseProtocol(()=>false),w=createEvidenceProgressWriter(res,options()),starts=[];
 const pending=completeEvidence(0,16,async(start,end)=>{starts.push([start,end]);return {rows:[],truncated:end-start===16,sourceVersion:'v1',fetchedAt:`observed-${start}-${end}`};},0,{onProgress:(value,scope)=>w.page({authority,page:{start:scope.start,end:scope.end,depth:scope.depth,features:[],returnedRows:value.rows.length,truncated:value.truncated,sourceVersion:value.sourceVersion,fetchedAt:value.fetchedAt,rowProvenance:value.rowProvenance}})});
 await tick();assert.deepEqual(starts,[[0,16]]);assert.equal(res.chunks.length,1);res.writeImpl=()=>true;res.emit('drain');const completed=await pending;assert.deepEqual(starts,[[0,16],[0,8],[8,16]]);
 await w.complete({...terminal,retrievals:completed.retrievals});assert.equal((await read(res)).status,'complete');
});

test('synchronous abort/close during write cannot be missed before native false return',async()=>{
 const {createEvidenceProgressWriter}=await library();for(const reason of ['abort','close']){const signal=new AbortController(),res=new ResponseProtocol(()=>{if(reason==='abort')signal.abort();else res.emit('close');return false;}),w=createEvidenceProgressWriter(res,options({signal:signal.signal}));
  await assert.rejects(w.page({authority,page}),reason==='abort'?{name:'AbortError'}:/close|response/i);assert.equal(res.chunks.length,1);assert.equal(res.ends,0);for(const event of ['drain','close','error'])assert.equal(res.listenerCount(event),0);
 }
});

test('synchronous drain during native write is observed and late errors reach only existing listener',async()=>{
 const {createEvidenceProgressWriter}=await library(),errors=[],res=new ResponseProtocol(()=>{res.emit('drain');return false;}),external=error=>errors.push(error.message);res.on('error',external);const w=createEvidenceProgressWriter(res,options());
 await w.page({authority,page});assert.deepEqual(res.listeners('error'),[external]);assert.equal(res.listenerCount('drain'),0);res.emit('error',Error('late controlled pre-terminal event'));assert.deepEqual(errors,['late controlled pre-terminal event']);
 await w.complete(terminal);assert.equal(w.snapshot().terminal,'complete');assert.equal((await read(res)).status,'complete');assert.deepEqual(res.listeners('error'),[external]);res.emit('error',Error('late controlled post-terminal event'));assert.equal(errors.length,2);assert.equal(w.snapshot().terminal,'complete');assert.equal(res.ends,1);
});

test('mutable page after local handoff cannot rewrite counted rows while drain is held',async()=>{
 const {createEvidenceProgressWriter}=await library(),res=new ResponseProtocol(()=>false),w=createEvidenceProgressWriter(res,options()),value=structuredClone(page),pending=w.page({authority,page:value});await tick();value.returnedRows=35000;res.emit('drain');await pending;assert.equal(w.snapshot().observedRows,0);assert.equal(JSON.parse(res.bytes().toString()).page.returnedRows,0);
});

test('synchronous end failure is explicit local failure, never a completed writer state',async()=>{
 const {createEvidenceProgressWriter}=await library(),res=new ResponseProtocol(),w=createEvidenceProgressWriter(res,options());res.end=()=>{throw Error('controlled end failure');};await w.page({authority,page});await assert.rejects(w.complete(terminal),/end failure/);assert.equal(w.snapshot().phase,'failed');assert.equal(w.snapshot().terminal,null);assert.equal(res.ends,0);
});

test('first page cannot consume an authority whose explicit incomplete terminal exceeds reserved bytes',async()=>{
 const {createEvidenceProgressWriter}=await library(),res=new ResponseProtocol(),w=createEvidenceProgressWriter(res,options({limits:{maxTotalBytes:10000,terminalReserveBytes:512}})),large=structuredClone(authority);large.source.hubUrl='https://example.org/'+'x'.repeat(1500);
 await assert.rejects(w.page({authority:large,page}),/reserve|terminal|bound/i);assert.deepEqual(res.headers,{});assert.equal(res.chunks.length,0);assert.equal(res.ends,0);assert.equal(w.snapshot().phase,'idle');
});


test('compact wire omits derivable feature origins and terminal rows, and reads back identically',async()=>{
 const {normalizeEvidence}=await import('../shared/evidence.js');
 const {createEvidenceProgressWriter}=await library();
 const at=(start,end)=>({start,end,sourceVersion:'v1',fetchedAt:'observed-'+start+'-'+end});
 const feature=(row,origin)=>{const value=normalizeEvidence(row,{assembly:'hg38',chrom:'chr1',track:'ncbiRefSeqCurated',format:'bed',fetchedAt:origin.fetchedAt,family:'interval',sourceVersion:'v1',sample:null,units:'count'});return {...value,provenance:{...value.provenance,retrievals:[origin]}};};
 const rows=[{chrom:'chr1',chromStart:2,chromEnd:5,name:'a',score:1},{chrom:'chr1',chromStart:9,chromEnd:12,name:'b',score:2}];
 const root=at(0,16),left=at(0,8),right=at(8,16);
 // A producer feature whose keys do not end in anchor/provenance/measurement stays whole.
 const odd=({anchor,provenance,measurement,...rest})=>({...rest,measurement,anchor,provenance});
 const pages=[{...root,depth:0,features:rows.map(row=>feature(row,root)),returnedRows:2,truncated:true,rowProvenance:[root,root]},{...left,depth:1,features:[odd(feature(rows[0],left))],returnedRows:1,truncated:false,rowProvenance:[left]},{...right,depth:1,features:[feature(rows[1],right)],returnedRows:1,truncated:false,rowProvenance:[right]}];
 const final={id:'ncbiRefSeqCurated',features:[pages[1].features[0],pages[2].features[0]],status:'ready',truncated:false,sourceVersion:'v1',sourceVersions:['v1'],versionStatus:'consistent',retrievals:[root,left,right],completeness:{complete:true,returned:2}};
 const results={};
 for(const compact of [false,true]){
  const res=new ResponseProtocol(),w=createEvidenceProgressWriter(res,options({compact}));
  const seen=[];for(const page of pages)await w.page({authority,page});await w.complete(final);
  const result=await readEvidenceProgress(new Response(res.bytes(),{headers:res.headers}),{expected:authority,onPage:page=>{seen.push(page);}});
  results[compact]={result,seen,text:res.bytes().toString()};
 }
 assert.equal(results.true.result.status,'complete');
 assert.equal(JSON.stringify(results.true.result),JSON.stringify(results.false.result),'same snapshot, same key order');
 assert.equal(JSON.stringify(results.true.seen),JSON.stringify(results.false.seen),'same validated pages');
 const frames=results.true.text.trim().split('\n').map(line=>JSON.parse(line));
 assert.equal(Object.hasOwn(frames[0].page.features[0],'anchor'),false);assert.equal(Object.hasOwn(frames[0].page.features[0],'provenance'),false);
 assert.equal(Object.hasOwn(frames[1].page.features[0],'anchor'),true,'nonstandard key order is sent whole');
 assert.equal(frames[3].snapshot.featuresFromPages,true);assert.equal(Object.hasOwn(frames[3].snapshot,'features'),false);
 assert.ok(results.true.text.length<results.false.text.length);
});
