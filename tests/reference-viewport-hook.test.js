import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {referenceTile} from '../shared/sequence-navigation.js';
const require=createRequire(import.meta.url),source=await readFile(new URL('../src/use-reference-viewport.js',import.meta.url),'utf8');
const isolated=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`).replace("import {api} from './api.js';",'').replace(/from '(\.\.?\/[^']+)'/g,(_,path)=>`from ${JSON.stringify(new URL('../src/'+path,import.meta.url).href)}`).replace('  useEffect(() => {','  const {api,setTimeout,clearTimeout}=environment;\n  useEffect(() => {');
const {useReferenceViewport,setup}=await import('data:text/javascript;base64,'+Buffer.from('let environment;export function setup(value){environment=value;}\n'+isolated).toString('base64'));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
function regionResponse(url,{base='A',...extra}={}){const query=new URL(url,'http://fixture').searchParams,start=Number(query.get('start')),end=Number(query.get('end'));return {genome:'hg38',chrom:query.get('chrom'),start,end,sequence:base.repeat(end-start),source:'UCSC',fetchedAt:'2026-10-22T00:00:00.000Z',tracks:query.get('tracks')==='true'?[{id:'optional'}]:[],warnings:[],...extra};}
const keyFor=(center,span=72)=>{const {start,end}=referenceTile(center,span,1000000);return `hg38:chr1:${start}:${end}`;};
async function fixture(options={}){const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:20,height:20},root=createRoot(canvas),timers=new Map(),requests=[],streams=[],loading=[],errors=[],chromosomes=[],assemblies=[],metadata=[];let id=0;
 const environment={setTimeout:(callback,delay)=>{timers.set(++id,{callback,delay});return id;},clearTimeout:key=>timers.delete(key),api:async url=>{requests.push(url);if(options.api)return options.api(url);if(url.includes('/chromosomes'))return [{name:'chr1',size:1000000}];const query=new URL(url,'http://fixture').searchParams,start=Number(query.get('start')),end=Number(query.get('end'));return regionResponse(url);}};
 setup(environment);let props={actorId:'fixture-actor',sessionToken:{},work:{id:'A'},state:{genome:'hg38',chrom:'chr1',start:0,end:12,sequence:'ACGTACGTACGT'},view:{center:5000,span:72},sceneLevel:'sequence',chromosomes:[{name:'chr1',size:1000000}],historyIndex:null,tileCache:{current:new Map()},setMetadataStatus:value=>metadata.push(value),setChromosomeAssembly:value=>assemblies.push(value),setChromosomes:value=>chromosomes.push(value),setStream:value=>streams.push(value),setLoadingTiles:value=>loading.push(value),fail:value=>errors.push(value)};function Harness(input){React.useLayoutEffect(()=>{if(!input.metadataScopeRef)return;const scope={assembly:input.state.genome,epoch:input.metadataRetryEpoch??0,token:input.metadataOwnerToken};input.metadataScopeRef.current=scope;return()=>{if(input.metadataScopeRef.current===scope)input.metadataScopeRef.current=null;};},[input.state.genome,input.metadataRetryEpoch,input.metadataOwnerToken]);useReferenceViewport(input);return null;}await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});return {timers,requests,streams,loading,errors,chromosomes,assemblies,metadata,get props(){return props;},async render(patch={}){props={...props,...patch};await act(async()=>root.render(React.createElement(Harness,props)));},async startTick(){assert.equal(timers.size,1);const [key,timer]=timers.entries().next().value;timers.delete(key);assert.equal(timer.delay,80);let pending;await act(async()=>{pending=timer.callback();});return {pending};},async tick(){assert.equal(timers.size,1);const [key,timer]=timers.entries().next().value;timers.delete(key);assert.equal(timer.delay,80);await act(async()=>timer.callback());},async close(){await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}};}

test('production viewport keeps80ms sequence-first publication before optional tracks and callback capture',async()=>{
 const optional=deferred(),f=await fixture({api:async url=>url.includes('/chromosomes')?[]:url.includes('tracks=true')?optional.promise:regionResponse(url,{base:'A',tracks:[]})});try{await f.render();assert.equal(f.requests.length,1);assert.equal(f.timers.size,1);const timer=[...f.timers.keys()][0];await f.render({fail:()=>assert.fail('fresh callback must not replace owner capture'),work:{id:'A'}});assert.equal([...f.timers.keys()][0],timer);await f.tick();assert.equal(f.requests.length,3);assert.ok(f.streams.length>=1);assert.equal(f.streams.find(value=>value.sequence)?.sequence,'A'.repeat(512));assert.deepEqual(f.streams[0].tracks,[]);await act(async()=>optional.resolve(regionResponse(f.requests.find(url=>url.includes('tracks=true')),{tracks:[{id:'genes'}],warnings:['partial']})));assert.equal(f.streams.at(-1).sequence,'A'.repeat(512));assert.deepEqual(f.streams.at(-1).tracks,[{id:'genes'}]);assert.deepEqual(f.streams.at(-1).warnings,['partial']);assert.equal(f.loading.at(-1),false);
 }finally{await f.close();assert.equal(f.timers.size,0);}
});

test('production viewport cancels delayed/inflight sequence publication and does not issue optional requests for obsolete tile',async()=>{
 const response=deferred(),f=await fixture({api:async url=>url.includes('/chromosomes')?[]:response.promise});try{await f.render();const first=[...f.timers.keys()][0];await f.render({view:{center:15000,span:72}});assert.equal(f.timers.has(first),false);const {pending}=await f.startTick();await f.render({historyIndex:2});await act(async()=>{response.resolve({sequence:'late',tracks:[]});await pending;});assert.equal(f.streams.filter(value=>value?.sequence).length,0,'only coordinate scaffolds may publish before verified DNA');assert.equal(f.requests.filter(url=>url.includes('tracks=true')).length,0);assert.equal(f.props.tileCache.current.size,0);
 }finally{await f.close();}
});

test('production viewport retires optional publication and keeps it outside immutable sequence cache',async()=>{
 const optional=deferred(),f=await fixture({api:async url=>url.includes('/chromosomes')?[]:url.includes('tracks=true')?optional.promise:regionResponse(url)});try{await f.render();await f.tick();const optionalURL=f.requests.find(url=>url.includes('tracks=true'));await f.render({view:{center:15000,span:72}});const count=f.streams.length;await act(async()=>optional.resolve(regionResponse(optionalURL,{tracks:[{id:'late-cached'}],warnings:[]})));assert.equal(f.streams.length,count);assert.equal(f.props.tileCache.current.size,0,'legacy exact-key cache is not biological authority');assert.equal(f.errors.length,0);
 }finally{await f.close();}
});

test('production viewport synchronously reuses verified coverage while byte LRU replaces legacy six-key policy',async()=>{
 const f=await fixture();try{for(let i=0;i<7;i++){await f.render({view:{center:5000+i*10000,span:72}});await f.tick();}assert.equal(f.props.tileCache.current.size,0);const requests=f.requests.filter(url=>url.includes('tracks=false')).length;await f.render({view:{center:5000,span:72}});assert.equal(f.timers.size,0);assert.equal(f.requests.filter(url=>url.includes('tracks=false')).length,requests,'optional metadata may refetch after its six-entry eviction; verified DNA does not');assert.equal(f.streams.at(-1).sequence,'A'.repeat(512));assert.equal(f.streams.at(-1).referenceCoverage.status,'ready');assert.match(f.streams.at(-1).referenceCoverage.provenance[0].sequenceHash,/^[a-f0-9]{64}$/);assert.equal(f.loading.at(-1),false);
 }finally{await f.close();}
});

test('production viewport preserves custom/replay/missing-work guards and updates actual custom metadata',async()=>{
 const custom=await fixture();try{await custom.render({state:{genome:'custom',chrom:'sequence',start:0,end:4,sequence:'ACGT'}});assert.deepEqual(custom.chromosomes,[[{name:'sequence',size:4}]]);assert.deepEqual(custom.assemblies,['custom']);assert.equal(custom.requests.length,0);assert.equal(custom.timers.size,0);await custom.render({state:{...custom.props.state,end:8,sequence:'ACGTACGT'}});assert.equal(custom.chromosomes.length,2);assert.deepEqual(custom.chromosomes.at(-1),[{name:'sequence',size:8}]);await custom.render({work:{id:'B'},state:{...custom.props.state,chrom:'FASTA|B',start:100,end:108}});assert.deepEqual(custom.chromosomes.at(-1),[{name:'FASTA|B',size:8}]);await custom.render({state:{...custom.props.state,sequence:'',end:100}});assert.deepEqual(custom.chromosomes.at(-1),[{name:'FASTA|B',size:0}]);assert.equal(custom.requests.length,0);assert.equal(custom.timers.size,0);}finally{await custom.close();}
 for(const patch of [{work:null},{historyIndex:1},{sceneLevel:'chromosome'},{view:{center:5000,span:100001}},{state:{genome:'hg38',chrom:'chr1',start:0,end:20000,sequence:'A'.repeat(20000)}}]){const f=await fixture();try{await f.render(patch);assert.equal(f.timers.size,0);assert.equal(f.requests.filter(url=>url.startsWith('/region?')).length,0);}finally{await f.close();}}
});

test('production viewport keeps metadata validation errors and current request failure handling',async()=>{
 const metadata=await fixture({api:async()=>({not:'a list'})});try{await metadata.render({historyIndex:1});assert.deepEqual(metadata.errors,['Chromosome metadata must be a list.']);}finally{await metadata.close();}
 const request=await fixture({api:async url=>{if(url.includes('/chromosomes'))return [];throw Error('reference unavailable');}});try{await request.render();await request.tick();assert.deepEqual(request.errors,['reference unavailable']);assert.equal(request.loading.at(-1),false);}finally{await request.close();}
});

test('reference metadata does not refetch on loaded contig or sequence-length changes',async()=>{
 const f=await fixture();try{await f.render({historyIndex:1});await f.render({state:{...f.props.state,chrom:'chr2',sequence:'A'.repeat(99)}});assert.equal(f.requests.filter(url=>url.includes('/chromosomes')).length,1);assert.equal(f.chromosomes.length,1);}finally{await f.close();}
});

test('App viewport hook retains metadata-plan-stream order with explicit actor-scoped reference ownership',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),call=app.indexOf('  const {scientific:referenceAccess,read:referenceReadAccess}=useReferenceViewport('),socket=app.indexOf('  useWorkspaceSocket('),replay=app.indexOf('  useWorkspacePlayback(');assert.ok(socket<call&&call<replay);assert.match(app,/tileCache = useRef\(new Map\(\)\)/);assert.match(source,/state.genome==='custom'\?state.chrom:null,state.genome==='custom'\?state.sequence.length:null/);assert.match(source,/\[view.center, view.span, sceneLevel, state.genome, state.chrom, chromosomes,scope,work\?\.id,historyIndex,sourceKey,intent\]/);assert.match(source,/tilePlan\?\.key,\s*viewportInsideLoaded,\s*state.genome,\s*state.chrom,\s*state.start,\s*state.end,\s*historyIndex,/);assert.match(source,/createReferenceSequenceStore\(\{actorId,sessionToken/);assert.doesNotMatch(source,/work\.owner/);assert.match(source,/work\?\.id,scope,sourceKey/);assert.doesNotMatch(app,/const tilePlan = useMemo/);
});

test('ineligible reference viewport retires loading status and stale fetch cannot clear an eligible successor',{timeout:20000},async()=>{
 for(const cause of ['replay','custom','missing-work']){
  const old=deferred(),current=deferred(),responses=[old,current],f=await fixture({api:async url=>url.includes('/chromosomes')?[]:url.includes('tracks=true')?regionResponse(url,{tracks:[],warnings:[]}):responses.shift().promise});let oldPending,currentPending;
  try{
   await f.render();const originalState=f.props.state;({pending:oldPending}=await f.startTick());assert.equal(f.loading.at(-1),true);
   await f.render(cause==='replay'?{historyIndex:1}:cause==='custom'?{state:{genome:'custom',chrom:'local',start:100,end:104,sequence:'ACGT'}}:{work:null});assert.equal(f.loading.at(-1),false);assert.equal(f.timers.size,0);
   await f.render({work:{id:'B'},historyIndex:null,state:originalState});({pending:currentPending}=await f.startTick());assert.equal(f.loading.at(-1),true);const count=f.loading.length;
   await act(async()=>{old.resolve({genome:'hg38',chrom:'chr1',sequence:'old',tracks:[]});await oldPending;});assert.equal(f.loading.length,count,'Retired fetch cannot clear the current loading status');assert.equal(f.loading.at(-1),true);assert.equal(f.streams.filter(value=>value?.sequence).length,0,'only coordinate scaffolds may publish before verified DNA');
   await act(async()=>{current.resolve(regionResponse(f.requests.filter(url=>url.includes('tracks=false')).at(-1),{base:'C',tracks:[]}));await currentPending;});assert.equal(f.loading.at(-1),false);assert.equal(f.streams.at(-1).sequence,'C'.repeat(512));assert.equal(f.errors.length,0);
  }finally{old.resolve({tracks:[]});current.resolve({tracks:[]});await Promise.allSettled([oldPending,currentPending].filter(Boolean));await f.close();}
 }
});

test('already queued canceled tile timer cannot restart ineligible loading or interfere with successor',{timeout:20000},async()=>{
 for(const cause of ['replay','custom','missing-work']){
  const f=await fixture();try{
   await f.render();const originalState=f.props.state,old=[...f.timers.values()][0].callback;
   await f.render(cause==='replay'?{historyIndex:1}:cause==='custom'?{state:{genome:'custom',chrom:'local',start:100,end:104,sequence:'ACGT'}}:{work:null});const requests=f.requests.length,loading=f.loading.length;
   await act(async()=>old());assert.equal(f.requests.length,requests);assert.equal(f.loading.length,loading);assert.equal(f.loading.at(-1),false);
   await f.render({work:{id:'B'},historyIndex:null,state:originalState});const timer=[...f.timers.keys()][0],restoredRequests=f.requests.length;await act(async()=>old());assert.equal(f.timers.has(timer),true);assert.equal(f.loading.at(-1),false);assert.equal(f.requests.length,restoredRequests,'Retired callback issues no request; restoration metadata is legitimate');await f.tick();assert.equal(f.loading.at(-1),false);assert.equal(f.streams.at(-1).sequence,'A'.repeat(512));
  }finally{await f.close();}
 }
});

test('metadata failure has assembly-qualified status and explicit GET-only retry succeeds without sequence navigation',{timeout:20000},async()=>{
 const first=deferred(),second=deferred(),responses=[first,second],scope={current:null},token={},f=await fixture({api:async url=>{assert.match(url,/\/genome\/hg38\/chromosomes$/);return responses.shift().promise;}});
 try{
  await f.render({historyIndex:1,metadataScopeRef:scope,metadataOwnerToken:token,metadataRetryEpoch:0,readMetadataScope:()=>scope.current});assert.deepEqual(f.metadata.at(-1),{assembly:'hg38',status:'pending',error:null});
  await act(async()=>{first.reject(Error('SIMULATED metadata unavailable'));});assert.equal(f.metadata.at(-1).status,'failed');assert.deepEqual(f.errors,['SIMULATED metadata unavailable']);
  await f.render({metadataRetryEpoch:1});assert.equal(f.metadata.at(-1).status,'pending');await act(async()=>{second.resolve([{name:'chr1',size:1000000},{name:'chr1_alt',size:500}]);});assert.equal(f.metadata.at(-1).status,'ready');assert.deepEqual(f.assemblies,['hg38']);assert.equal(f.chromosomes.at(-1)[1].name,'chr1_alt');assert.equal(f.requests.length,2);assert.equal(f.requests.some(url=>url.startsWith('/region?')),false);
 }finally{first.resolve([]);second.resolve([]);await f.close();}
});

test('metadata scope suppresses retired assembly failure and token-only change restarts pending GET',{timeout:20000},async()=>{
 const old=deferred(),current=deferred(),responses=[old,current],scope={current:null},f=await fixture({api:async()=>responses.shift().promise});
 try{
  await f.render({historyIndex:1,metadataScopeRef:scope,metadataOwnerToken:{},readMetadataScope:()=>scope.current});await f.render({metadataOwnerToken:{}});assert.equal(f.requests.length,2);
  await act(async()=>{old.reject(Error('Obsolete metadata failure'));});assert.equal(f.errors.length,0);assert.equal(f.metadata.at(-1).status,'pending');await act(async()=>{current.resolve([{name:'chr1',size:1000000}]);});assert.equal(f.metadata.at(-1).status,'ready');assert.equal(f.chromosomes.length,1);
 }finally{old.resolve([]);current.resolve([]);await f.close();}
});

test('held metadata deadline becomes actionable failed status and explicit retry succeeds with independent tile timers',{timeout:20000},async()=>{
 const held=deferred(),metadataTimers=new Map();let serial=0,attempts=0;const f=await fixture({api:async url=>{assert.match(url,/\/genome\/hg38\/chromosomes$/);if(++attempts===1)return held.promise;return [{name:'chr1',size:1000000}];}});
 try{
  await f.render({historyIndex:1,metadataSetTimer:(callback,delay)=>{assert.equal(delay,20000);metadataTimers.set(++serial,callback);return serial;},metadataClearTimer:id=>metadataTimers.delete(id)});assert.equal(f.metadata.at(-1).status,'pending');assert.equal(metadataTimers.size,1);assert.equal(f.timers.size,0);
  await act(async()=>metadataTimers.values().next().value());assert.equal(f.metadata.at(-1).status,'failed');assert.match(f.metadata.at(-1).error,/remains unconfirmed/);assert.equal(metadataTimers.size,0);assert.equal(f.chromosomes.length,0);
  await f.render({metadataRetryEpoch:1});assert.equal(f.metadata.at(-1).status,'ready');assert.equal(attempts,2);assert.equal(metadataTimers.size,0);assert.deepEqual(f.assemblies,['hg38']);assert.equal(f.requests.every(url=>url.endsWith('/chromosomes')),true);const statusCount=f.metadata.length;
  await act(async()=>{held.resolve([{name:'late',size:123}]);});assert.equal(f.metadata.length,statusCount);assert.equal(f.chromosomes.at(-1)[0].name,'chr1');
 }finally{held.resolve([]);await f.close();}
});

test('original spatial request tiles stay bounded at chromosome edges and retain visible working DNA exemption',async()=>{
 for(const view of [{center:20,span:32},{center:999990,span:20},{center:500000,span:100000}]){const f=await fixture();try{await f.render({view});await f.tick();const url=f.requests.find(value=>value.includes('tracks=false'));assert.ok(url);const query=new URL(url,'http://fixture').searchParams,start=Number(query.get('start')),end=Number(query.get('end'));assert.ok(start>=0&&end<=1000000&&end>start);assert.ok(end-start<=100000,'original100kb request cap unchanged');assert.ok(start<=Math.max(0,Math.floor(view.center-view.span/2)));assert.ok(end>=Math.min(1000000,Math.ceil(view.center+view.span/2)));}finally{await f.close();}}
 const f=await fixture();try{await f.render({state:{...f.props.state,start:4964,end:5036,sequence:'A'.repeat(72)},view:{center:5000,span:72}});assert.equal(f.timers.size,0);assert.equal(f.requests.some(url=>url.startsWith('/region?')),false,'spatialtile padding cannot force fetch when actual visible DNA is already loaded');}finally{await f.close();}
});


test('resident visible navigation observes the actual warm store without replacing its publication',async()=>{
 const {createNavigationTimingRecorder}=await import('../shared/navigation-timing.js');
 const recorder=createNavigationTimingRecorder(),owner=recorder.activate(),f=await fixture();
 const begin=()=>{const handle=recorder.begin(owner,{intervalSize:32,lodFrom:'sequence',lodTo:'sequence',source:'ucsc-reference'});return {isCurrent:()=>true,reference:recorder.referenceObservers(handle)};};
 try{
  await f.render({evidenceContextOwner:'source-intent',timing:begin()});await f.tick();
  const publication=f.streams.at(-1),requests=f.requests.length;
  await f.render({view:{center:5001,span:32},timing:begin()});
  const sample=recorder.snapshot(owner).samples.at(-1);
  assert.equal(sample.segments.cache,'warm');
  assert.notEqual(sample.stages['cache-lookup-start'],null);
  assert.notEqual(sample.stages['cache-lookup-end'],null);
  assert.equal(f.streams.at(-1),publication);
  assert.equal(f.requests.length,requests);assert.equal(f.timers.size,0);
  await f.render({view:{center:5002,span:32},timing:{...begin(),isCurrent:()=>false}});
  assert.equal(recorder.snapshot(owner).samples.at(-1).segments.cache,'unavailable','retired measurement cannot observe a cache hit');
 }finally{await f.close();recorder.dispose();}
});
