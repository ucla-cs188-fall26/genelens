import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {EventEmitter} from 'node:events';
import {installGenomeReferenceRoutes} from '../server/genome-reference-routes.js';
import {createWorkspaceRequestAccess} from '../server/workspace-request-access.js';
import {readEvidenceProgress} from '../shared/evidence-progress-wire.js';

// Actual catalog/chromosome/trackData/UCSC broker code; ONLY provider transport
// and clock are controlled. No internet, server/browser, or new product seam.
async function providerFixture(run,{type='bed',unknown=false,held=false,rowsAt=null,versionAt=null}={}){
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-progress-producer-')),prior={fetch:globalThis.fetch,data:process.env.BIOLENS_DATA,now:Date.now,setTimer:globalThis.setTimeout,clearTimer:globalThis.clearTimeout},requests=[];let module,releaseBody,enteredBody;
 const bodyEntered=new Promise(resolve=>enteredBody=resolve),bodyGate=new Promise(resolve=>releaseBody=resolve),jobs=[];
 try{
  process.env.BIOLENS_DATA=directory;let now=prior.now(),serial=0;const timers=new Set();Date.now=()=>now;
  globalThis.setTimeout=(callback,delay,...args)=>{const id=++serial,at=now+delay;timers.add(id);queueMicrotask(()=>{if(timers.delete(id)){now=Math.max(now,at);callback(...args);}});return id;};globalThis.clearTimeout=id=>timers.delete(id);
  globalThis.fetch=async(url,{signal})=>{
   const parsed=new URL(url),query=new URLSearchParams(parsed.search.slice(1).replaceAll(';','&'));requests.push({endpoint:parsed.pathname,query:Object.fromEntries(query),signal});
   const json=async()=>{if(parsed.pathname==='/list/chromosomes')return {chromosomes:{chr1:100}};if(parsed.pathname==='/list/tracks')return {hg38:{providerTrack:{shortLabel:'Declared fixture',longLabel:'SIMULATED provider adapter',type}}};
    assert.equal(parsed.pathname,'/getData/track');assert.equal(query.get('track'),'providerTrack');if(held){enteredBody();await bodyGate;}
    const start=Number(query.get('start')),end=Number(query.get('end')),version=versionAt?versionAt(start,end):unknown?null:'v1';
    return {...(version!==null?{dataTime:version}:{}),providerTrack:rowsAt?rowsAt(start,end):[{chromStart:1,chromEnd:10,name:'Actual normalized row',strand:'+'}],...(end-start===16?{maxItemsLimit:true}:{})};};
   return {ok:true,status:200,json};
  };
  module=await import('../server/genome.js?progress-producer='+crypto.randomUUID());
  const invokeTrack=(...args)=>{const job=module.trackData(...args);job.catch(()=>{});jobs.push(job);return job;},track=(id,options={},demand={})=>invokeTrack('hg38','chr1',0,16,id,'custom',options,demand);
  await run({module,requests,track,invokeTrack,bodyEntered,releaseBody});
 }finally{
  try{
   releaseBody();await Promise.allSettled(jobs);await module?.flushReferenceCacheWrites();
   for(let turn=0;module?.referenceProviderStats().tasks&&turn<40;turn++)await new Promise(resolve=>setImmediate(resolve));
   if(module){const stats=module.referenceProviderStats();assert.equal(stats.tasks,0,'actual provider tasks retired before global restore');assert.equal(stats.subscribers,0,'actual provider subscribers released');assert.equal(stats.active,0,'actual provider permits released');assert.equal(stats.principals,0,'actual provider principal registry released');}
  }finally{
   globalThis.fetch=prior.fetch;Date.now=prior.now;globalThis.setTimeout=prior.setTimer;globalThis.clearTimeout=prior.clearTimer;if(prior.data===undefined)delete process.env.BIOLENS_DATA;else process.env.BIOLENS_DATA=prior.data;
   await fs.rm(directory,{recursive:true,force:true});
  }
 }
}

for(const mode of ['standard','hub','unknown'])test(`actual ${mode} producer preserves normalJSON terminal and exact canonical progressive origin`,{timeout:10000},()=>providerFixture(async f=>{
 const hubUrl=mode==='hub'?'https://example.org/declared-hub.txt':undefined,catalog=await f.module.catalog('hg38',{hubUrl}),definition=catalog[0],pages=[];
 assert.equal(definition.sourceTrack,'providerTrack');if(mode==='hub')assert.notEqual(definition.id,definition.sourceTrack);
 const ordinary=await f.track(definition.id,{hubUrl}),progressive=await f.track(definition.id,{hubUrl,onProgress:value=>pages.push(value)});
 assert.deepEqual(progressive,ordinary,'delivery must not change ANY normalJSON fields, provenance or fullterminal result');assert.equal(pages.length,3,'actual root and both compatible child pages reach the option callback');
 for(const value of pages){assert.equal(value.authority.source.catalogId,definition.id);assert.equal(value.authority.source.sourceTrack,definition.sourceTrack);assert.equal(value.authority.source.hubUrl,hubUrl??null);assert.equal(value.authority.source.sample,null);assert.equal(value.page.features[0].provenance.track,definition.id);assert.equal(value.page.features[0].anchor.assembly,'hg38');assert.equal(value.page.features[0].anchor.contig,'chr1');assert.equal(value.page.features[0].provenance.retrievals[0].start,value.page.start);assert.equal(value.page.returnedRows,1);assert.ok(Object.isFrozen(value.page));}
 assert.equal(progressive.features.length,1);assert.equal(progressive.features[0].provenance.retrievals.length,2);assert.equal(progressive.sourceVersion,mode==='unknown'?'not supplied':'v1');assert.equal(progressive.versionStatus,mode==='unknown'?'unverified':'consistent');
 const routed=routeFixture(f.invokeTrack).invoke({id:definition.id,hubUrl});await routed.done;assert.equal(routed.res.ends,1);assert.equal(routed.res.jsonValue,undefined);const decoded=await readEvidenceProgress(new Response(Buffer.concat(routed.res.chunks),{headers:routed.res.headers}),{expected:pages[0].authority});assert.equal(decoded.status,'complete');assert.deepEqual(decoded.snapshot,{...ordinary,sourceVersion:mode==='unknown'?null:'v1'});assert.equal(ordinary.sourceVersion,mode==='unknown'?'not supplied':'v1','wire copy must not mutate actual normalJSON result');
 assert.equal(f.requests.filter(row=>row.endpoint==='/getData/track').length,3,'progress observer must not add provider starts; actual compatible cache reuse retained');
 for(const row of f.requests.filter(row=>row.endpoint==='/getData/track')){assert.equal(row.query.maxItemsOutput,'5000');assert.equal(row.query.track,'providerTrack');assert.equal(row.query.hubUrl,hubUrl);}
},{unknown:mode==='unknown'}));

class ResponseProtocol extends EventEmitter{
 constructor(){super();this.headers={};this.chunks=[];this.ends=0;this.destroyCalls=0;this.destroyed=false;this.writableEnded=false;this.headersSent=false;}
 setHeader(key,value){this.headers[key.toLowerCase()]=value;}
 write(value){this.headersSent=true;this.chunks.push(Buffer.from(value));return true;}
 end(){this.ends++;this.writableEnded=true;this.emit('finish');}
 destroy(){this.destroyCalls++;this.destroyed=true;this.emit('close');}
 json(value){this.jsonValue=value;this.headersSent=true;this.emit('finish');}
}
function routeFixture(trackData){
 const token='a'.repeat(64),expired='b'.repeat(64),db={users:{verified:{id:'verified'}},sessions:{[token]:{userId:'verified',expires:Date.now()+60000},[expired]:{userId:'verified',expires:0}}},routes=new Map(),demands=[],{session}=createWorkspaceRequestAccess({getDatabase:()=>db});
 installGenomeReferenceRoutes({get:(name,handler)=>routes.set(name,handler)},{session,trackData:(...args)=>{demands.push(args.at(-1));return trackData(...args);}});
 const invoke=(query={},cookie='')=>{const req=Object.assign(new EventEmitter(),{headers:{cookie},params:{},query:{genome:'hg38',chrom:'chr1',start:'0',end:'16',id:'providerTrack',kind:'custom',delivery:'progressive',principal:'account:spoof',priority:'0',...query}}),res=new ResponseProtocol(),done=routes.get('/api/track')(req,res);return {req,res,done};};
 return {invoke,demands,token,expired};
}

test('actual session cookie, expired and anonymous route demand keep canonical principal and fixed background policy',async()=>{
 const f=routeFixture(async()=>({status:'unsupported',features:[]}));for(const [cookie,principal]of [['biolens='+f.token,'account:verified'],['biolens='+f.expired,'anonymous'],['','anonymous']]){const read=f.invoke({delivery:undefined},cookie);await read.done;assert.equal(f.demands.at(-1).principal,principal);assert.equal(f.demands.at(-1).kind,'background');assert.ok(f.demands.at(-1).signal instanceof AbortSignal);assert.equal(read.req.listenerCount('aborted'),0);assert.equal(read.res.listenerCount('close'),0);assert.equal(JSON.stringify(f.demands.at(-1)).includes(f.token),false);}
});

test('actual missing catalog/hub/unsupported adapter cannot emit progressive headers or claim ready', {timeout:10000},async()=>{
 for(const kind of ['missing','bad-hub','unsupported'])await providerFixture(async f=>{
  const routes=routeFixture(f.invokeTrack),read=routes.invoke(kind==='missing'?{id:'absent'}:kind==='bad-hub'?{hubUrl:'http://localhost/private'}:{});
  await assert.rejects(read.done,error=>kind==='unsupported'?error.status===422:/catalog|hub/i.test(error.message));assert.deepEqual(read.res.headers,{});assert.equal(read.res.chunks.length,0);assert.equal(read.res.jsonValue,undefined);assert.equal(f.requests.filter(row=>row.endpoint==='/getData/track').length,0);
 },{type:kind==='unsupported'?'chain':'bed'});
});

test('actual progressive response disconnect aborts current UCSC subscriber and late decode emits no frames', {timeout:10000},()=>providerFixture(async f=>{
 const routes=routeFixture(f.invokeTrack),read=routes.invoke({},'biolens='+routes.token);await f.bodyEntered;assert.equal(routes.demands[0].principal,'account:verified');assert.equal(routes.demands[0].kind,'background');read.res.emit('close');await read.done;
 assert.equal(routes.demands[0].signal.aborted,true);assert.equal(f.requests.at(-1).signal.aborted,true);assert.equal(f.requests.filter(row=>row.endpoint==='/getData/track').length,1);assert.equal(read.res.chunks.length,0);assert.equal(read.res.jsonValue,undefined);assert.equal(read.res.destroyed,true);assert.equal(read.res.destroyCalls,1);assert.equal(read.req.listenerCount('aborted'),0);assert.equal(read.res.listenerCount('close'),0);f.releaseBody();
},{held:true}));

test('actual progressive invalid organism/chromosome/track and nonfunction observer never publish or read source rows', {timeout:10000},()=>providerFixture(async f=>{
 let published=0;const observer=()=>published++;
 for(const args of [['unsupported','chr1',0,16,'providerTrack'],['hg38','chr2',0,16,'providerTrack'],['hg38','chr1',0,16,'bad/track']])await assert.rejects(f.invokeTrack(...args,'custom',{onProgress:observer}),/organism|Chromosome|track/i);
 await assert.rejects(f.invokeTrack('hg38','chr1',0,16,'providerTrack','custom',{onProgress:'not a function'}),TypeError);assert.equal(published,0);assert.equal(f.requests.filter(row=>row.endpoint==='/getData/track').length,0);
}));

test('actual progressive clipped/outside request refuses exact root while ordinary JSON retains legacy clipping/empty semantics', {timeout:10000},()=>providerFixture(async f=>{
 const ordinary=await f.invokeTrack('hg38','chr1',0,101,'providerTrack','custom',{});assert.equal(ordinary.status,'ready');assert.equal(f.requests.at(-1).query.end,'100');const empty=await f.invokeTrack('hg38','chr1',100,101,'providerTrack','custom',{});assert.equal(empty.status,'empty');assert.deepEqual(empty.bounds,{start:100,end:100});const before=f.requests.filter(row=>row.endpoint==='/getData/track').length;let published=0;
 for(const [start,end]of [[0,101],[100,101]])await assert.rejects(f.invokeTrack('hg38','chr1',start,end,'providerTrack','custom',{onProgress:()=>published++}),error=>error.status===416);assert.equal(published,0);assert.equal(f.requests.filter(row=>row.endpoint==='/getData/track').length,before);
}));

test('actual unsupported adapter retains normal JSON declaration but progressive refuses before rows/observer', {timeout:10000},()=>providerFixture(async f=>{
 const ordinary=await f.track('providerTrack');assert.equal(ordinary.status,'unsupported');assert.deepEqual(ordinary.features,[]);assert.equal(ordinary.compatibility.state,'unsupported');let published=0;await assert.rejects(f.track('providerTrack',{onProgress:()=>published++}),error=>error.status===422);assert.equal(published,0);assert.equal(f.requests.filter(row=>row.endpoint==='/getData/track').length,0);
},{type:'chain'}));

test('actual unmapped source row remains explicit mapping loss and normal JSON partial, not empty/complete', {timeout:10000},()=>{
 const rawRows=[{chromStart:'unmapped',chromEnd:9,name:'Invalid source coordinates',strand:'+'},{chromStart:1,chromEnd:10,name:'Valid source coordinates',strand:'-'}],before=structuredClone(rawRows);
 return providerFixture(async f=>{const normal=await f.track('providerTrack'),pages=[],progressive=await f.track('providerTrack',{onProgress:value=>pages.push(value)});assert.deepEqual(progressive,normal);assert.equal(normal.status,'partial');assert.equal(normal.completeness.complete,false);assert.equal(normal.completeness.returned,2);assert.equal(normal.completeness.invalidCoordinates,1);assert.equal(normal.features.length,1);assert.equal(pages.length,3);
  for(const value of pages){assert.equal(value.page.returnedRows,2);assert.equal(value.page.mappingIncomplete,true);assert.equal(value.page.features.length,1);assert.equal(value.page.rowProvenance.length,1);assert.deepEqual(value.page.features[0].details,rawRows[1]);assert.equal(value.page.features[0].provenance.retrievals[0].start,value.page.start);}const routed=routeFixture(f.invokeTrack).invoke();await routed.done;assert.equal(routed.res.ends,1);const decoded=await readEvidenceProgress(new Response(Buffer.concat(routed.res.chunks),{headers:routed.res.headers}),{expected:pages[0].authority});assert.equal(decoded.status,'incomplete');assert.equal(decoded.snapshot.features.length,1);assert.equal(decoded.snapshot.features[0].provenance.retrievals.length,1);assert.equal(decoded.snapshot.completeness.returned,2);assert.deepEqual(rawRows,before);
 },{rowsAt:()=>rawRows});
});

test('actual changed provider versions keep original normal partial and per-observation versions, never conceal conflict', {timeout:10000},()=>providerFixture(async f=>{
 const normal=await f.track('providerTrack'),pages=[],progressive=await f.track('providerTrack',{onProgress:value=>pages.push(value)});assert.deepEqual(progressive,normal);assert.equal(normal.status,'partial');assert.equal(normal.truncated,true);assert.equal(normal.versionStatus,'conflicting');assert.deepEqual(normal.sourceVersions,['v1','v2']);assert.match(normal.completionError,/version changed/i);assert.equal(pages.length,3);assert.deepEqual(pages.map(value=>value.page.sourceVersion),['v1','v1','v2']);assert.equal(normal.features[0].provenance.retrievals.length,1,'original parent retained, not mixed children');const routed=routeFixture(f.invokeTrack).invoke();await routed.done;assert.equal(routed.res.ends,1);const decoded=await readEvidenceProgress(new Response(Buffer.concat(routed.res.chunks),{headers:routed.res.headers}),{expected:pages[0].authority});assert.equal(decoded.status,'incomplete');assert.equal(decoded.snapshot.features[0].provenance.retrievals.length,1);assert.equal(JSON.parse(routed.res.chunks.at(-1).toString()).type,'incomplete');
},{versionAt:start=>start===8?'v2':'v1'}));

test('actual observer rejection escapes bounded completion and never starts child provider or becomes normal partial success', {timeout:10000},()=>providerFixture(async f=>{
 const sentinel=Error('Controlled observer rejection');let published=0;await assert.rejects(f.track('providerTrack',{onProgress:()=>{published++;throw sentinel;}}),error=>error.name==='ProgressDeliveryError'&&error.cause===sentinel);assert.equal(published,1);assert.deepEqual(f.requests.filter(row=>row.endpoint==='/getData/track').map(row=>[row.query.start,row.query.end]),[['0','16']]);
}));
