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
import {researchExamples} from '../shared/research-examples.js';
import {activateWorkspaceFieldActor,workspaceFieldStore} from '../src/workspace-field-owner.js';
import {compileRarePreparationHooks} from './helpers/rare-preparation-hooks.js';

const require=createRequire(import.meta.url);
const rarePreparationURL=await compileRarePreparationHooks();
let serial=0;
async function fixture(action,run,{obsolete=false}={}){
  const keys=['window','localStorage','IS_REACT_ACT_ENVIRONMENT','__researchActions'];
  const prior=Object.fromEntries(keys.map(key=>[key,globalThis[key]])),storage=new Map();
  globalThis.window=new EventTarget();globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
  let actor='actor-A',root,holdLookup=false,boundary=null;
  const workspaceId='research-lifetime-'+(++serial),state={...initialState(),genome:'custom',chrom:'SIMULATED',sequence:'ACGT',reference:'ACGT'};
  const manifest={...await createAnalysisRun({module:'rare',input:researchExamples.rare,workspaceId,scope:'scenario',valueKind:'simulated',outputType:'cohort-allocation',modelVersion:'biolens-research 0.1.0'}),status:'running'};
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
  globalThis.__researchActions=service;
  try{
    const url=new URL('../src/ResearchPanel.jsx',import.meta.url);let source=await readFile(url,'utf8');
    source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>{
      if(path==='./RareResearchPreparationFields.jsx')return `import ${binding} from ${JSON.stringify(rarePreparationURL)};`;
      if(path.endsWith('.jsx'))return `const ${binding}=()=>null;`;
      if(path==='./api.js')return 'const {api,download}=globalThis.__researchActions;';
      if(path==='./use-workspace-jobs.js')return 'const {useWorkspaceJobs,workspaceJobs}=globalThis.__researchActions;';
      return `import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)};`;
    });
    assert.ok(source.includes('  const prefix ='));
    source=source.replace('  const prefix =','  globalThis.__researchActions.actions={run,cancel:()=>cancel()};globalThis.__researchActions.snapshot={busy,cancelPending,result,runManifest};\n  const prefix =');
    source+=`\nimport {renderRarePreparation} from ${JSON.stringify(new URL('./helpers/rare-preparation-hooks.js',import.meta.url).href)};function capture(type,props,...children){return {type,props,children};}export function Mounted(props){return renderRarePreparation(ResearchPanel(props));}`;
    const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'}),{Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#research-'+serial);
    const canvas={width:20,height:20};root=createRoot(canvas);
    await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
    function seed(){if(seeded.has(actor))return;seeded.add(actor);if(action==='cancel')workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'research:tool:rare','runManifest',null),manifest);if(obsolete)for(const key of ['busy','cancelPending'])workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'research:tool:rare',key,false),true);}
    const render=()=>act(async()=>root.render(React.createElement(Mounted,{workspaceId,actorId:actor,state,onError:error=>errors.push(error),onRecord:async(...args)=>records.push(args)})));
    await act(async()=>activateWorkspaceFieldActor(actor));seed();await render();
    const switchActor=async next=>{await act(async()=>{activateWorkspaceFieldActor(null);root.render(null);});actor=next;await act(async()=>activateWorkspaceFieldActor(actor));seed();await render();};
    await run({posts,gets,errors,records,refreshes,manifest,actions:()=>service.actions,snapshot:()=>service.snapshot,switchActor,retire:()=>act(async()=>activateWorkspaceFieldActor(null)),holdLookup:()=>{holdLookup=true;},lookups,invoke:async callback=>{let promise;boundary=pending();await act(async()=>{promise=callback();await Promise.race([promise,boundary.promise]);});boundary=null;return {promise};},resolve:async(request,value)=>act(async()=>request.resolve(value)),reject:async request=>act(async()=>request.reject(new Error('private original failure')))});
  }finally{
    if(root)await act(async()=>root.unmount());await act(async()=>activateWorkspaceFieldActor(null));
    for(const key of keys){if(prior[key]===undefined)delete globalThis[key];else globalThis[key]=prior[key];}
  }
}

for(const action of ['cancel','run']){
  for(const retirement of ['replacement','ABA','precommit revocation'])test(`actual Research ${action}: retired unissued callback ${retirement}`,()=>fixture(action,async f=>{
    const old=f.actions()[action];
    if(retirement==='precommit revocation')await f.retire();else {await f.switchActor('actor-B');if(retirement==='ABA')await f.switchActor('actor-A');}
    const call=await f.invoke(old),issued=f.posts.slice();
    for(const request of issued)await f.resolve(request,{});await call.promise;
    assert.equal(issued.length,0,'Retired callback must not dispatch scientific/cancellation POST');
  }));
  test(`actual Research ${action}: current explicit original action`,()=>fixture(action,async f=>{
    const call=await f.invoke(f.actions()[action]);assert.equal(f.posts.length,1);const request=f.posts[0];assert.equal(request.actor,'actor-A');
    if(action==='cancel'){assert.ok(request.path.endsWith('/research/'+f.manifest.id+'/cancel'));assert.deepEqual(request.body,{});}
    else {assert.ok(request.path.endsWith('/research/rare'));assert.deepEqual(request.body.input,researchExamples.rare);assert.equal(typeof request.body.runId,'string');}
    await f.resolve(request,{});await call.promise;assert.deepEqual(f.errors,[]);
    if(action==='run')assert.equal(f.records.length,1,'Original scientific result recording remains intact');
  }));
}

test('actual Research mount retires seeded obsolete flight flags without submitting',()=>fixture('run',async f=>{
  assert.equal(f.snapshot().busy,false);assert.equal(f.snapshot().cancelPending,false);assert.equal(f.posts.length,0);
  for(const key of ['busy','cancelPending'])assert.equal(workspaceFieldStore.value(workspaceFieldStore.acquire(f.manifest.workspaceId,'research:tool:rare',key,false)),false);
},{obsolete:true}));

for(const outcome of ['success','failure'])test(`actual Research cancellation: held ${outcome} isolated after actor replacement`,()=>fixture('cancel',async f=>{
  const call=await f.invoke(f.actions().cancel),request=f.posts[0];await f.switchActor('actor-B');const before={...f.snapshot()},refreshes=f.refreshes.length;
  if(outcome==='success')await f.resolve(request,{});else await f.reject(request);await call.promise;
  assert.equal(f.posts.length,1);assert.deepEqual(f.snapshot(),before);assert.equal(f.refreshes.length,refreshes);assert.deepEqual(f.errors,[]);
}));

test('actual Research Run: held outstanding lookup cannot cross real history-owner unmount',()=>fixture('run',async f=>{
  f.holdLookup();const call=await f.invoke(f.actions().run);assert.equal(f.lookups.length,1);await f.switchActor('actor-B');
  await f.resolve(f.lookups[0],{runs:[]});await call.promise;assert.equal(f.posts.length,0);assert.equal(f.records.length,0);
}));

test('actual Research Run: already-issued original result remains recordable without another submission',()=>fixture('run',async f=>{
  const call=await f.invoke(f.actions().run),request=f.posts[0];assert.ok(request);await f.switchActor('actor-B');
  await f.resolve(request,{originalOutput:'retained scientific output'});await call.promise;
  assert.equal(f.posts.length,1);assert.equal(f.records.length,1);assert.equal(f.records[0][2],request.path.split('/')[2]);assert.deepEqual(f.errors,[]);
}));

for(const action of ['run','cancel']){
  test(`actual Research ${action}: settled old flight does not strand returning actor`,()=>fixture(action,async f=>{
    const call=await f.invoke(f.actions()[action]),request=f.posts[0];await f.switchActor('actor-B');
    await f.resolve(request,{originalOutput:'original result'});await call.promise;await f.switchActor('actor-A');
    assert.equal(f.posts.length,1,'Returning owner cannot automatically resubmit');
    assert.equal(f.snapshot().busy,false);assert.equal(f.snapshot().cancelPending,false);
    if(action==='run')assert.equal(f.records[0][1].manifest.id,request.body.runId,'Original issued result retains exact original identity');
  }));
  test(`actual Research ${action}: old completion cannot clear current B held lock`,()=>fixture(action,async f=>{
    const old=await f.invoke(f.actions()[action]),first=f.posts[0];await f.switchActor('actor-B');
    const current=await f.invoke(f.actions()[action]);assert.equal(f.posts.length,2);const before={...f.snapshot()};
    await f.resolve(first,{originalOutput:'original result'});await old.promise;assert.deepEqual(f.snapshot(),before);
    await f.resolve(f.posts[1],{originalOutput:'current result'});await current.promise;
  }));
}
