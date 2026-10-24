// Actual ResearchPanel hooks and workspace fields; only unrelated child JSX and
// job monitoring are inert. This is not DOM, server, solver or native evidence.
import test from 'node:test';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState} from '../shared/model.js';
import {researchArtifactEntry,researchArtifactUrl} from '../shared/research-artifact-catalog.js';
import {compileRarePreparationHooks} from './helpers/rare-preparation-hooks.js';
const require=createRequire(import.meta.url);let serial=0;
const rarePreparationURL=await compileRarePreparationHooks();
const text=x=>typeof x==='string'||typeof x==='number'?String(x):Array.isArray(x)?x.map(text).join(''):text(x?.children||[]);
const nodes=x=>!x||typeof x!=='object'?[]:[x,...(x.children||[]).flatMap(nodes)];
function published(){const {set,name}=researchArtifactEntry('rare-v4-f6877fd','rare_manifest.json');return [{...set,setId:set.id,name,url:researchArtifactUrl(set,name),manifestUrl:researchArtifactUrl(set,set.manifest),valueKind:'simulated'}];}
async function mounted(run){
 const actorScope=createVerifiedToolActor("actor-A");
 const keys=['window','localStorage','IS_REACT_ACT_ENVIRONMENT','__researchRead'],prior=Object.fromEntries(keys.map(key=>[key,globalThis[key]])),storage=new Map(),reads=[],calls=[],errors=[],exports=[],records=[];let root,scientificResult=null,recordedResolve;const recorded=new Promise(resolve=>{recordedResolve=resolve;});
 globalThis.window=new EventTarget();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const services={api:(path,body,options)=>{calls.push({path,body,options});if(path==='/research/artifacts')return new Promise((resolve,reject)=>reads.push({resolve,reject,signal:options?.signal}));if(path==='/research/rare'&&body!==undefined&&scientificResult)return Promise.resolve(scientificResult);return Promise.resolve([]);},download:(...args)=>exports.push(args),useWorkspaceJobs:()=>({jobs:[],runs:[]}),workspaceJobs:{ensure(){},async refresh(){}}};globalThis.__researchRead=services;
 let props={state:{...initialState(),genome:'custom',chrom:'SIMULATED',start:0,end:4,sequence:'ACGT',reference:'ACGT'},workspaceId:'research-read-'+(++serial),actorId:'actor-A',onError:error=>errors.push(error),onRecord(){throw Error('Metadata read must not record science');}};
 try{
  const url=new URL('../src/ResearchPanel.jsx',import.meta.url);let source=await readFile(url,'utf8');
  source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>{
   if(path==='./RareResearchPreparationFields.jsx')return `import ${binding} from ${JSON.stringify(rarePreparationURL)};`;
   if(path.endsWith('.jsx'))return `const ${binding}=()=>null;`;
   if(path==='./api.js')return 'const {api,download}=globalThis.__researchRead;';
   if(path==='./use-workspace-jobs.js')return 'const {useWorkspaceJobs,workspaceJobs}=globalThis.__researchRead;';
   return `import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)};`;
  });
  source+=`\nimport {renderRarePreparation} from ${JSON.stringify(new URL('./helpers/rare-preparation-hooks.js',import.meta.url).href)};const owner=globalThis.__researchRead;function capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}export function Mounted(props){owner.tree=ResearchPanel(props);return renderRarePreparation(owner.tree);}`;
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'}),{Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#research-read-'+serial);
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};actorScope.activate(props.actorId);await act(async()=>root.render(React.createElement(Mounted,props)));};await render({});
  const find=predicate=>nodes(services.tree).find(predicate),section=()=>find(n=>n.props.className==='benchmark-section'),button=name=>nodes(section()).find(n=>n.type==='button'&&text(n).replace(/\s+/g,' ').trim()===name);
  await run({reads,calls,errors,exports,records,recorded,render,enableRun:async result=>{scientificResult=result;await render({workspaceId:null,onRecord:(...args)=>{records.push(args);recordedResolve();}});},unmount:async()=>{await act(async()=>root.unmount());root=null;},props:()=>props,find,button,allText:()=>text(services.tree).replace(/\s+/g,' ').trim(),text:()=>text(section()).replace(/\s+/g,' ').trim(),settle:async(index,value,reject=false)=>act(async()=>reads[index][reject?'reject':'resolve'](value))});
 }finally{try{for(const read of reads)read.reject(Error('fixture retired'));if(root)await act(async()=>root.unmount());}finally{actorScope.retire();for(const key of keys)if(prior[key]===undefined)delete globalThis[key];else globalThis[key]=prior[key];}}
}
test('published synthetic artifact read has local pending/failure and same-source GET retry preserving manual input',()=>mounted(async f=>{
 const before=structuredClone(f.props().state),editor=()=>f.find(n=>n.type==='textarea'&&n.props.className==='json-editor'),draft=JSON.stringify({SIMULATED:'manual research draft retained'});
 await act(async()=>editor().props.onChange({target:{value:draft}}));assert.equal(f.reads.length,1);assert.match(f.text(),/Published synthetic experiment snapshots, not patient observations/);
 assert.match(f.text(),/Loading.*artifact/i,'pending is not an empty catalog');
 await f.settle(0,Error('SIMULATED catalog offline'),true);assert.match(f.text(),/SIMULATED catalog offline/);const retry=f.button('Retry artifact catalog');assert.ok(retry,'explicit same-source catalog retry');
 await act(async()=>{retry.props.onClick();retry.props.onClick();});assert.equal(f.reads.length,2,'one failure control starts at most one read');await f.settle(1,published());
 assert.match(f.text(),/cumulative-evidence-review-v2/);assert.equal(editor().props.value,draft);assert.deepEqual(f.props().state,before);assert.ok(f.calls.every(c=>c.body===undefined));
 await act(async()=>retry.props.onClick());assert.equal(f.reads.length,2,'retired retry cannot restart completed read');
}));
test('settled empty catalog is explicit rather than pending or a claim of zero scientific evidence',()=>mounted(async f=>{
 await f.settle(0,[]);assert.match(f.text(),/No published.*artifact|artifact catalog is empty/i);assert.doesNotMatch(f.text(),/Loading.*artifact/i);assert.match(f.text(),/not patient observations/);assert.ok(f.calls.every(c=>c.body===undefined));
}));
test('actor ABA and unmount retire catalog successes and errors without scientific writes',()=>mounted(async f=>{
 await f.render({actorId:'actor-B'});await f.render({actorId:'actor-A'});assert.equal(f.reads.length,3,'returning actor gets a new current read, not old A authority');
 await f.settle(0,published());assert.doesNotMatch(f.text(),/cumulative-evidence-review-v2/);await f.settle(1,Error('retired B failure'),true);assert.deepEqual(f.errors,[]);
 await f.unmount();await f.settle(2,Error('unmounted failure'),true);assert.deepEqual(f.errors,[]);assert.ok(f.calls.every(c=>c.body===undefined));
}));
test('invalid inventory fails locally and a module-empty inventory is not a globally empty catalog',()=>mounted(async f=>{
 await f.settle(0,{files:published()});assert.match(f.text(),/invalid.*inventory/i);assert.deepEqual(f.errors,[]);const retry=f.button('Retry artifact catalog');assert.ok(retry);await act(async()=>{retry.props.onClick();});
 const {set,name}=researchArtifactEntry('reference-tissue','tissue_manifest.json');await f.settle(1,[{...set,setId:set.id,name,url:researchArtifactUrl(set,name)}]);assert.match(f.text(),/No published artifacts for this research module/);assert.doesNotMatch(f.text(),/No published artifacts are available in this catalog/);assert.ok(f.calls.every(c=>c.body===undefined));
}));
test('workspace and replay transitions retire reads but preserve current published catalog access',()=>mounted(async f=>{
 const original=f.props().workspaceId;await f.render({workspaceId:original+'-other'});await f.render({workspaceId:original,readOnly:true,replayRevision:2});assert.equal(f.reads.length,3);assert.match(f.text(),/current published artifact catalog.*not.*historical run/i);
 await f.settle(0,Error('retired live read'),true);await f.settle(1,published());assert.deepEqual(f.errors,[]);assert.doesNotMatch(f.text(),/cumulative-evidence-review-v2/);await f.settle(2,published());assert.match(f.text(),/cumulative-evidence-review-v2/);assert.equal(f.find(n=>n.props.id==='research-input').props.readOnly,true);assert.ok(f.calls.every(c=>c.body===undefined));
}));
test('pending and failed auxiliary postrun catalog do not hold busy or damage completed scientific output',()=>mounted(async f=>{
 const result={method:'SIMULATED controlled response; no solver executed',feasible:true,metrics:{fixture:1},explanation:'Synthetic control, not biological evidence'};
 await f.enableRun(result);const initial=f.reads.length-1;await f.settle(initial,published());
 let completion;await act(async()=>{completion=f.find(n=>n.props.className==='primary run-solver').props.onClick();await f.recorded;await Promise.resolve();});
 assert.equal(f.records.length,1,'actual run and recording paths reached');assert.equal(f.reads.length,initial+2,'postrun catalog refresh started');
 const currentRun=()=>f.find(n=>n.props.className==='primary run-solver');assert.equal(currentRun().props.disabled,false,'stalled auxiliary GET must not retain scientific busy');assert.match(f.allText(),/Run completed/);
 const exportResult=()=>f.find(n=>n.props['aria-label']==='Export research result');assert.ok(exportResult());await act(async()=>exportResult().props.onClick());const before=JSON.parse(f.exports.at(-1)[1]);assert.deepEqual(before.result,result);assert.equal(before.manifest.status,'completed');
 await f.settle(initial+1,Error('SIMULATED postrun catalog failure'),true);await act(async()=>{await completion;});assert.deepEqual(f.errors,[]);assert.match(f.text(),/SIMULATED postrun catalog failure/);
 await act(async()=>f.button('Retry artifact catalog').props.onClick());await f.settle(initial+2,published());await act(async()=>exportResult().props.onClick());assert.deepEqual(JSON.parse(f.exports.at(-1)[1]),before,'catalog recovery preserves exact recorded result/manifest/input');assert.equal(f.records.length,1);assert.equal(f.calls.filter(c=>c.body!==undefined).length,1,'only explicit scientific run POST, never retry');
}));
test('owned catalog signals abort on owner replacement and unmount while late abort rejection stays inert',()=>mounted(async f=>{
 assert.ok(f.reads[0].signal,'catalog GET has its own cancellation signal');assert.equal(f.reads[0].signal.aborted,false);await f.render({actorId:'replacement'});assert.equal(f.reads[0].signal.aborted,true);assert.equal(f.reads[1].signal.aborted,false);
 const aborted=Object.assign(Error('retired auxiliary abort'),{name:'AbortError'});await f.settle(0,aborted,true);assert.deepEqual(f.errors,[]);assert.match(f.text(),/Loading.*artifact/i);
 await f.unmount();assert.equal(f.reads[1].signal.aborted,true);await f.settle(1,aborted,true);assert.deepEqual(f.errors,[]);assert.ok(f.calls.every(c=>c.body===undefined));
}));
test('same-owner postrun refresh supersedes pending mount and current retry remains authoritative',()=>mounted(async f=>{
 const result={method:'SIMULATED control; no scientific engine execution',feasible:true,metrics:{fixture:2}};
 await f.enableRun(result);const mount=f.reads.length-1;assert.equal(f.reads[mount].signal.aborted,false);
 let completion;await act(async()=>{completion=f.find(n=>n.props.className==='primary run-solver').props.onClick();await f.recorded;await Promise.resolve();});await act(async()=>{await completion;});
 const refresh=mount+1;assert.equal(f.reads.length,refresh+1);assert.equal(f.reads[mount].signal.aborted,true,'same owner scientific completion retires its pending mount read');assert.equal(f.reads[refresh].signal.aborted,false);
 await f.settle(refresh,Error('current refresh failed'),true);const retry=f.button('Retry artifact catalog');assert.ok(retry);await act(async()=>{retry.props.onClick();retry.props.onClick();});assert.equal(f.reads.length,refresh+2);assert.equal(f.reads[refresh].signal.aborted,true);assert.equal(f.reads[refresh+1].signal.aborted,false,'current recovery GET is not aborted by retired cleanup');
 await f.settle(refresh+1,[]);assert.match(f.text(),/No published artifacts are available in this catalog/);await f.settle(mount,published());assert.doesNotMatch(f.text(),/cumulative-evidence-review-v2/,'transport ignoring abort cannot overwrite newer ready inventory');assert.match(f.text(),/No published artifacts are available in this catalog/);assert.deepEqual(f.errors,[]);assert.equal(f.records.length,1);assert.equal(f.calls.filter(c=>c.body!==undefined).length,1);
}));
