import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState} from '../shared/model.js';
import {createAnalysisRun} from '../shared/analysis-run.js';
import {examples as optimizationExamples} from '../shared/examples.js';
import {activateWorkspaceFieldActor,workspaceFieldStore} from '../src/workspace-field-owner.js';

const require=createRequire(import.meta.url);
let serial=0;
async function fixture(action,run,{obsolete=false}={}){
  const keys=['window','localStorage','IS_REACT_ACT_ENVIRONMENT','__optimizationActions'];
  const prior=Object.fromEntries(keys.map(key=>[key,globalThis[key]])),storage=new Map();
  globalThis.window=new EventTarget();globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
  let actor='actor-A',root,holdLookup=false,boundary=null;
  const workspaceId='optimization-lifetime-'+(++serial),state={...initialState(),genome:'custom',chrom:'SIMULATED',sequence:'ACGT',reference:'ACGT'};
  const manifest={...await createAnalysisRun({module:'crispr',input:optimizationExamples.crispr,workspaceId,scope:'scenario',valueKind:'simulated',outputType:'cohort-allocation',modelVersion:'biolens-research 0.1.0'}),status:'running'};
  const posts=[],gets=[],errors=[],records=[],refreshes=[],lookups=[],seeded=new Set();
  function pending(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
  const service={api:(path,body)=>{
    if(body!==undefined){const request={...pending(),actor,path,body};posts.push(request);boundary?.resolve();return request.promise;}
    gets.push({actor,path});
    if(path.endsWith('/computation-policies')){
      if(holdLookup){const request=pending();lookups.push(request);boundary?.resolve();return request.promise;}
      return Promise.resolve({runs:[]});
    }
    return Promise.resolve([]);
  },download(){},useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{async refresh(id){refreshes.push({actor,id});}}};
  globalThis.__optimizationActions=service;
  try{
    const url=new URL('../src/OptimizationPanel.jsx',import.meta.url);let source=await readFile(url,'utf8');
    source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>{
      if(path.endsWith('.jsx'))return `const ${binding}=()=>null;`;
      if(path==='./api.js')return 'const {api,download}=globalThis.__optimizationActions;';
      if(path==='./use-workspace-jobs.js')return 'const {useWorkspaceJobs,workspaceJobs}=globalThis.__optimizationActions;';
      return `import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)};`;
    });
    assert.ok(source.includes('  const currency='));
    source=source.replace('  const currency=','  globalThis.__optimizationActions.actions={run};globalThis.__optimizationActions.snapshot={busy,result,runManifest};\n  const currency=');
    source+='\nfunction capture(type,props,...children){return {type,props,children};}export function Mounted(props){OptimizationPanel(props);return null;}';
    const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'}),{Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#optimization-'+serial);
    const canvas={width:20,height:20};root=createRoot(canvas);
    await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
    function seed(){if(seeded.has(actor))return;seeded.add(actor);workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'optimization','ownership:crispr',{}),{$dataset:'user-supplied'});if(obsolete)workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'optimization:tool:crispr','busy',false),true);}
    const render=()=>act(async()=>root.render(React.createElement(Mounted,{workspaceId,workspaceRevision:0,historyToken:{eventCount:0,headEventId:null},annotationUserId:actor,state,onError:error=>errors.push(error),onRecord:async(...args)=>records.push(args)})));
    await act(async()=>activateWorkspaceFieldActor(actor));seed();await render();
    const switchActor=async next=>{await act(async()=>{activateWorkspaceFieldActor(null);root.render(null);});actor=next;await act(async()=>activateWorkspaceFieldActor(actor));seed();await render();};
    await run({posts,gets,errors,records,refreshes,manifest,actions:()=>service.actions,snapshot:()=>service.snapshot,switchActor,retire:()=>act(async()=>activateWorkspaceFieldActor(null)),holdLookup:()=>{holdLookup=true;},lookups,invoke:async callback=>{let promise;boundary=pending();await act(async()=>{promise=callback();await Promise.race([promise,boundary.promise]);});boundary=null;return {promise};},resolve:async(request,value)=>act(async()=>request.resolve(value)),reject:async request=>act(async()=>request.reject(new Error('private original failure')))});
  }finally{
    if(root)await act(async()=>root.unmount());await act(async()=>activateWorkspaceFieldActor(null));
    for(const key of keys){if(prior[key]===undefined)delete globalThis[key];else globalThis[key]=prior[key];}
  }
}

for(const retirement of ['replacement','ABA','precommit revocation'])test(`actual Optimization Run: retired unissued callback ${retirement}`,()=>fixture('run',async f=>{
  const old=f.actions().run;
  if(retirement==='precommit revocation')await f.retire();else {await f.switchActor('actor-B');if(retirement==='ABA')await f.switchActor('actor-A');}
  const call=await f.invoke(old),issued=f.posts.slice();
  for(const request of issued)await f.resolve(request,{});await call.promise;
  assert.equal(issued.length,0,'Retired capability cannot dispatch optimization');
}));
test('actual Optimization Run: current pinned input and original recording remain exact',()=>fixture('run',async f=>{
  const call=await f.invoke(f.actions().run);assert.equal(f.posts.length,1);const request=f.posts[0];
  assert.equal(request.path,'/optimize/crispr');const {computation,...input}=request.body;
  assert.deepEqual(input,optimizationExamples.crispr);assert.equal(computation.workspaceId,f.manifest.workspaceId);assert.equal(typeof computation.requestId,'string');
  await f.resolve(request,{originalOutput:'actual controlled result'});await call.promise;assert.equal(f.records.length,1);assert.deepEqual(f.errors,[]);
}));
test('actual Optimization Run: held ledger lookup cannot cross history owner unmount',()=>fixture('run',async f=>{
  f.holdLookup();const call=await f.invoke(f.actions().run);assert.equal(f.lookups.length,1);await f.switchActor('actor-B');
  await f.resolve(f.lookups[0],{runs:[]});await call.promise;assert.equal(f.posts.length,0);assert.equal(f.records.length,0);
}));
test('actual Optimization Run: already-issued original result remains recordable',()=>fixture('run',async f=>{
  const call=await f.invoke(f.actions().run);assert.equal(f.posts.length,1);const request=f.posts[0];await f.switchActor('actor-B');
  await f.resolve(request,{originalOutput:'retained original output'});await call.promise;assert.equal(f.posts.length,1);assert.equal(f.records.length,1);assert.deepEqual(f.errors,[]);
}));
test('actual Optimization Run: returning actor is not stranded by settled original flight',()=>fixture('run',async f=>{
  const call=await f.invoke(f.actions().run),request=f.posts[0];await f.switchActor('actor-B');
  await f.resolve(request,{originalOutput:'original result'});await call.promise;await f.switchActor('actor-A');
  assert.equal(f.posts.length,1);assert.equal(f.snapshot().busy,false);
  assert.equal(f.records[0][1].manifest.id,request.body.computation.requestId);
}));
test('actual Optimization Run: old completion cannot clear B held lock',()=>fixture('run',async f=>{
  const old=await f.invoke(f.actions().run),first=f.posts[0];await f.switchActor('actor-B');
  const current=await f.invoke(f.actions().run);assert.equal(f.posts.length,2);const before={...f.snapshot()};
  await f.resolve(first,{originalOutput:'original result'});await old.promise;assert.deepEqual(f.snapshot(),before);
  await f.resolve(f.posts[1],{originalOutput:'current result'});await current.promise;
}));
test('actual Optimization mount retires seeded obsolete busy flag without submitting',()=>fixture('run',async f=>{
  assert.equal(f.snapshot().busy,false);assert.equal(f.posts.length,0);
  assert.equal(workspaceFieldStore.value(workspaceFieldStore.acquire(f.manifest.workspaceId,'optimization:tool:crispr','busy',false)),false);
},{obsolete:true}));

