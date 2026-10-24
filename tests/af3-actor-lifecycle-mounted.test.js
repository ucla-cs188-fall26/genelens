import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {createWorkspaceScience} from '../src/workspace-science.js';
import {activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';

const require=createRequire(import.meta.url),text=value=>typeof value==='string'||typeof value==='number'?String(value):Array.isArray(value)?value.map(text).join(''):value?.children?text(value.children):'';
const nodes=node=>!node||typeof node!=='object'?[]:[node,...(node.children||[]).flatMap(nodes)];
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const manifest={schema:'biolens-af3-provider-capabilities/1',provider:{id:'test',name:'Declared test provider'},model:{name:'AlphaFold3',version:null},modelVersionStatus:'unknown',adapterVersion:'biolens-af3-http-jobs/1',input:{dialect:'alphafold3',versions:[1]},entities:['dna','protein'],limits:{maxChains:3,maxTotalResidues:100,maxResiduesPerChain:{dna:80,protein:60}},cancellation:{supported:true},declaration:{source:'Operator test declaration',reviewedAt:'2026-10-20T00:00:00.000Z',accessAndLicense:'operator-confirmed'}};
const ready=()=>({configured:true,submissionReady:true,capabilityStatus:'ready',providerIdentity:'a'.repeat(64),providerContractHash:'b'.repeat(64),manifest:structuredClone(manifest),cancellationSupported:true,legacyCancellationSupported:true});
let serial=0;
async function fixture(run){
 const keys=['window','localStorage','IS_REACT_ACT_ENVIRONMENT','__afActorAudit'],prior=Object.fromEntries(keys.map(key=>[key,globalThis[key]]));
 globalThis.window=new EventTarget();globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const storage=new Map();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
 const actor=createVerifiedToolActor('actor-A'),requests=[],posts=[],lookups=[],refreshes=[],errors=[],exports=[];
 let currentActor='actor-A',root,props,monitoredJobs=[],context={readOnly:false,replaySnapshot:null},activeWorkspace;
 const workspace={id:'shared-af3-'+(++serial),owner:'actor-A',members:['actor-A','actor-B'],roles:{'actor-A':'owner','actor-B':'editor'},state:{name:'Same DNA',genome:'custom',chrom:'SIMULATED',sequence:'ACGT',reference:'ACGT',start:0},structureEvidence:[],structureCorrespondences:[]};
 activeWorkspace=workspace;
 const workRef={current:workspace},statusIdentity={current:{workspaceId:workspace.id,userId:currentActor}},loadGeneration={current:1};
 const service={api:(path,body)=>{
  if(path==='/alphafold/config'){const request={...deferred(),actor:currentActor};requests.push(request);return request.promise;}
  if(path.startsWith('/alphafold/database/')){const request={...deferred(),actor:currentActor,path};lookups.push(request);return request.promise;}
  if(body!==undefined){const request={...deferred(),actor:currentActor,path,body};posts.push(request);return request.promise;}
  return Promise.resolve([]);
 },download:(name,raw)=>exports.push({actor:currentActor,name,raw}),useWorkspaceJobs:()=>({jobs:monitoredJobs,similarity:[]}),workspaceJobs:{ensure(){},async refresh(id){refreshes.push({actor:currentActor,id});}}};
 globalThis.__afActorAudit=service;
 try{
  const url=new URL('../src/AlphaFoldPanel.jsx',import.meta.url);let source=await readFile(url,'utf8');
  source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>{
   if(path.endsWith('.jsx'))return `const ${binding}=()=>null;`;
   if(path==='./api.js')return 'const {api,download}=globalThis.__afActorAudit;';
   if(path==='./use-workspace-jobs.js')return 'const {useWorkspaceJobs,workspaceJobs}=globalThis.__afActorAudit;';
   return `import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)};`;
  });
  source+='\nconst owner=globalThis.__afActorAudit;function capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}export function Mounted(props){owner.tree=AlphaFoldPanel(props);return null;}';
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'}),{Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#actor-'+serial);
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  function currentProps(){const {scientificToolError}=createWorkspaceScience({work:activeWorkspace,user:{id:currentActor},historyIndex:context.readOnly?0:null,workRef,statusIdentity,loadGeneration,fail:message=>errors.push({actor:currentActor,message})});return {work:{...activeWorkspace},...context,mutationsAllowed:true,onError:scientificToolError};}
  const render=async()=>{props=currentProps();await act(async()=>root.render(React.createElement(Mounted,{...props,key:context.readOnly?context.replaySnapshot?.key:'live-'+activeWorkspace.id})));};
  await render();
  const find=predicate=>nodes(service.tree).find(predicate),button=label=>find(node=>node.type==='button'&&text(node).replace(/\s+/g,' ').trim()===label),field=id=>find(node=>node.props.id===id),policy=action=>find(node=>typeof node.type==='function'&&node.props.action===action);
  const change=async(id,value)=>act(async()=>field(id).props.onChange({target:{value}}));
  const searchConsent=()=>find(node=>node.type==='label'&&text(node).includes('Send this protein sequence and email')).children.find(node=>node?.type==='input');
  const consent=async()=>{await act(async()=>button('Similarity search').props.onClick());await act(async()=>searchConsent().props.onChange({target:{checked:true}}));};
  const settle=async(request,value)=>act(async()=>request.resolve(value));
  async function switchActor(next){
   // Actual retireAuthWorkspace clears work and App's !work branch unmounts the
   // drawer before a verified account reloads the same workspace. Do not invent
   // same-instance continuity from the drawer's workspace-only key.
   await act(async()=>actor.activate(null));workRef.current=null;statusIdentity.current={workspaceId:null,userId:null};loadGeneration.current++;
   await act(async()=>root.render(null));service.tree=null;
   currentActor=next;monitoredJobs=[];actor.activate(next);workRef.current=workspace;statusIdentity.current={workspaceId:workspace.id,userId:next};await render();
  }
  await run({workspace,requests,posts,lookups,refreshes,errors,exports,field,button,policy,change,consent,searchConsent,switchActor,settle,tree:()=>service.tree,
   setJobs:async rows=>{monitoredJobs=rows;await render();},changeContext:async patch=>{if(patch.workspaceId){activeWorkspace={...workspace,id:patch.workspaceId};workRef.current=activeWorkspace;statusIdentity.current={workspaceId:activeWorkspace.id,userId:currentActor};}context={...context,...patch};await render();},revokeAndInvoke:async callback=>act(async()=>{currentActor=null;statusIdentity.current={workspaceId:null,userId:null};workRef.current=null;activateWorkspaceFieldActor(null);callback();})});
 }finally{
  try{await act(async()=>{for(const request of requests)request.resolve({configured:false});for(const lookup of lookups)lookup.resolve([]);for(const post of posts)post.resolve({id:'owned-original'});});if(root)await act(async()=>root.unmount());}
  finally{actor.retire();for(const key of keys)if(prior[key]===undefined)delete globalThis[key];else globalThis[key]=prior[key];}
 }
}

for(const next of ['actor-B','actor-A'])test(`retired A similarity callback cannot submit A private data after actual null/unmount to ${next}`,()=>fixture(async f=>{
 await f.settle(f.requests[0],ready());await f.change('af-email','private-A@example.test');await f.change('af-protein','MKKK');await f.consent();
 const retired=f.button('Find similar proteins').props.onClick,oldPolicy=f.policy('protein-similarity').props.onAuthorization,oldAfPolicy=f.policy('alphafold3').props.onAuthorization;
 await f.switchActor('actor-B');await f.settle(f.requests.at(-1),ready());
 assert.equal(f.field('af-email').props.value,'');assert.equal(f.field('af-protein').props.value,'');assert.equal(f.searchConsent().props.checked,false);assert.equal(f.field('af3-transmission-consent').props.checked,false);
 if(next==='actor-A'){await f.switchActor('actor-A');await f.settle(f.requests.at(-1),ready());assert.equal(f.field('af-email').props.value,'private-A@example.test');assert.equal(f.searchConsent().props.checked,false);}
 await act(async()=>{oldPolicy({trigger:'policy',policyId:'old-A'});oldAfPolicy({trigger:'policy',policyId:'old-A-af3'});});assert.equal(f.button('Find similar proteins').props.disabled,true);assert.equal(f.button('Submit AlphaFold3 job').props.disabled,true);
 await act(async()=>{retired();});
 if(f.posts.length){assert.equal(f.posts[0].actor,next);assert.equal(f.posts[0].body.email,'private-A@example.test');assert.equal(f.posts[0].body.sequence,'MKKK');}
 assert.equal(f.posts.length,0,'A retired literal callback must not dispatch using the replacement browser session');
}));

test('held declaration and database lookup retire through actual null/unmount without adopting A private record',()=>fixture(async f=>{
 await f.change('af-accession','P12345');let held;await act(async()=>{held=f.button('Look up AlphaFold database').props.onClick();});assert.equal(f.lookups.length,1);
 await f.switchActor('actor-B');await f.settle(f.requests.at(-1),{configured:false});await f.settle(f.requests[0],ready());await f.settle(f.lookups[0],[{entryId:'AF-PRIVATE-A',uniprotDescription:'Private A result'}]);await act(async()=>held);
 assert.doesNotMatch(text(f.tree()),/Private A result|AF-PRIVATE-A/);assert.equal(f.field('af-accession').props.value,'');assert.equal(f.field('af-email').props.value,'');assert.equal(f.posts.length,0);assert.equal(f.errors.length,0);
}));

test('already-issued A AF3 request stands but its late acknowledgement cannot clear B current consent or adopt data',()=>fixture(async f=>{
 await f.settle(f.requests[0],ready());await act(async()=>f.button('New prediction').props.onClick());await act(async()=>f.field('af3-transmission-consent').props.onChange({target:{checked:true}}));let held;
 await act(async()=>{held=f.button('Submit AlphaFold3 job').props.onClick();});assert.equal(f.posts.length,1);assert.equal(f.posts[0].actor,'actor-A');
 await f.switchActor('actor-B');await f.settle(f.requests.at(-1),ready());await act(async()=>f.field('af3-transmission-consent').props.onChange({target:{checked:true}}));
 await f.settle(f.posts[0],{id:'private-A-job',input:{name:'Private A response'}});await act(async()=>held);
 assert.equal(f.field('af3-transmission-consent').props.checked,true);assert.doesNotMatch(text(f.tree()),/Private A response|private-A-job/);assert.equal(f.posts.length,1,'No replay or extra submission');
}));

test('fresh B explicit similarity action preserves exact B input and one original request identity',()=>fixture(async f=>{
 await f.settle(f.requests[0],ready());await f.switchActor('actor-B');await f.settle(f.requests.at(-1),ready());
 await f.change('af-email','private-B@example.test');await f.change('af-protein','MALA');await f.consent();assert.equal(f.button('Find similar proteins').props.disabled,false);let held;
 await act(async()=>{held=f.button('Find similar proteins').props.onClick();});assert.equal(f.posts.length,1);assert.equal(f.posts[0].actor,'actor-B');assert.equal(f.posts[0].body.email,'private-B@example.test');assert.equal(f.posts[0].body.sequence,'MALA');assert.equal(f.posts[0].body.consent,true);assert.ok(f.posts[0].body.computation.requestId);
 await f.settle(f.posts[0],{id:'B-original'});await act(async()=>held);assert.equal(f.field('af-email').props.value,'private-B@example.test');assert.equal(f.errors.length,0);
}));

test('actual auth and App source establish null-work drawer unmount before replacement account',async()=>{
 const transitions=await readFile(new URL('../src/workspace-auth-transitions.js',import.meta.url),'utf8'),app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),drawer=await readFile(new URL('../src/ScientificToolDrawer.jsx',import.meta.url),'utf8');
 assert.match(transitions,/activateWorkspaceFieldActor\(null\)/);assert.match(transitions,/workRef\.current=null/);assert.match(transitions,/setWork\(null\)/);
 const empty=app.indexOf('if (!work)'),mounted=app.indexOf('<ScientificToolDrawer ');assert.ok(empty>=0&&mounted>empty,'Empty-work early shell precedes real drawer');assert.match(drawer,/<AlphaFoldPanel key=\{keyedPanelIdentity\}/);
});

test('actual actor revocation rejects retained submit synchronously before a replacement render',()=>fixture(async f=>{
 await f.settle(f.requests[0],ready());await f.change('af-email','private-A@example.test');await f.change('af-protein','MKKK');await f.consent();
 const captured=f.button('Find similar proteins').props.onClick;await f.revokeAndInvoke(captured);assert.equal(f.posts.length,0,'Actual actor availability, not just last committed epoch/render, gates dispatch');
}));

test('retired lookup cannot dispatch a private old accession GET into replacement session',()=>fixture(async f=>{
 await f.change('af-accession','PRIVATE-A');const retired=f.button('Look up AlphaFold database').props.onClick;
 await f.switchActor('actor-B');await act(async()=>{retired();});assert.equal(f.lookups.length,0);
}));

test('retired direct AF3 cancellation callback cannot dispatch into replacement session',()=>fixture(async f=>{
 await f.settle(f.requests[0],ready());await f.setJobs([{id:'original-A-job',status:'running',userId:'actor-A',input:{name:'A job'},providerContract:{manifest:structuredClone(manifest)}}]);
 const retired=f.button('Request cancellation of A job').props.onClick;await f.switchActor('actor-B');await act(async()=>{retired();});assert.equal(f.posts.length,0);
}));

for(const mode of ['workspace','replay'])test(`retired similarity callback cannot issue after actual ${mode} panel key replacement`,()=>fixture(async f=>{
 await f.settle(f.requests[0],ready());await f.change('af-email','private-A@example.test');await f.change('af-protein','MKKK');await f.consent();const retired=f.button('Find similar proteins').props.onClick;
 await f.changeContext(mode==='workspace'?{workspaceId:f.workspace.id+'-other'}:{readOnly:true,replaySnapshot:{key:'historical-0',revision:0,at:0}});
 await act(async()=>{retired();});assert.equal(f.posts.length,0);
}));
