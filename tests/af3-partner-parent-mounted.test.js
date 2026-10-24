import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useSyncExternalStore} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {api} from '../src/api.js';
import {readWorkspaceToolField} from '../src/use-workspace-field.js';
import {createWorkspaceJobService} from '../src/workspace-jobs.js';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
import {ScientificDestinationProvider} from '../src/scientific-destination-context.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');let serial=0;
async function fixture(run,{replay=false}={}){
 const actor=createVerifiedToolActor('partner-parent'),host=createMountedNativeHost(),key='__partnerParent'+(++serial),prior={fetch:globalThis.fetch,act:globalThis.IS_REACT_ACT_ENVIRONMENT},requests=[],exports=[],errors=[];
 const work={id:'SIMULATED-partner-parent-'+serial,state:{name:'SIMULATED local input',sequence:'ACGT',genome:'custom',chrom:'SIMULATED',start:0,source:'SIMULATED',sequenceRevision:{id:'SIMULATED-r1'}},structureEvidence:[],structureCorrespondences:[]},before=structuredClone(work),scope=replay?'alphafold:replay:SIMULATED-past':'alphafold';let root,Panel,request=null;const destinationOwner={};
 const service=createWorkspaceJobService({schedule:()=>({}),unschedule(){},request:async path=>{requests.push({method:'GET',path,monitor:true});return path.endsWith('/computation-policies')?{runs:[],policies:[]}:[];}});
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.fetch=async(url,options)=>{
  requests.push({method:options.method,path:String(url)});assert.equal(options.method,'GET','No scientific mutation during local partner preparation');
  if(url==='/api/alphafold/config')return {ok:true,json:async()=>({configured:false,submissionReady:false,reason:'SIMULATED offline',providerIdentity:null,providerContractHash:null})};
  if(url===`/api/workspaces/${work.id}/structure-evidence`)return {ok:true,json:async()=>[]};
  throw Error('Undeclared partner parent fixture read '+url);
 };
 const env={native:host.create,api,download:(...args)=>exports.push(args),workspaceJobs:service,useWorkspaceJobs:id=>useSyncExternalStore(fn=>service.subscribe(id,fn),()=>service.snapshot(id))};globalThis[key]=env;
 async function compile(url){let source=await readFile(url,'utf8'),changes=[];for(const node of parse(source,{sourceType:'module',plugins:['jsx']}).program.body.filter(node=>node.type==='ImportDeclaration')){
  const path=node.source.value;let replacement;
  if(path==='lucide-react')replacement=node.specifiers.map(specifier=>`const ${specifier.local.name}=()=>null;`).join('');
  else if(path==='./api.js')replacement=`const {api,download}=globalThis[${JSON.stringify(key)}];`;
  else if(path==='./use-workspace-jobs.js')replacement=`const {workspaceJobs,useWorkspaceJobs}=globalThis[${JSON.stringify(key)}];`;
  else if(path.endsWith('.jsx')&&path!=='./AF3PartnerFields.jsx')replacement=node.specifiers.map(specifier=>`const ${specifier.local.name}=()=>null;`).join('');
  if(replacement!==undefined){changes.push({start:node.start,end:node.end,value:replacement});continue;}
  const target=path.startsWith('.')?new URL(path,url):null,href=target?(path.endsWith('.jsx')?await compile(target):target.href):pathToFileURL(require.resolve(path)).href;changes.push({start:node.source.start,end:node.source.end,value:JSON.stringify(href)});
 }for(const change of changes.sort((a,b)=>b.start-a.start))source=source.slice(0,change.start)+change.value+source.slice(change.end);source+=`\nconst native=globalThis[${JSON.stringify(key)}].native;`;const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'native'});return 'data:text/javascript;base64,'+Buffer.from(code).toString('base64');}
 try{Panel=(await import(await compile(new URL('../src/AlphaFoldPanel.jsx',import.meta.url)))).default,canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});const render=async()=>act(async()=>root.render(React.createElement(ScientificDestinationProvider,{request,open:true,panel:'alphafold',owner:destinationOwner},React.createElement(Panel,{work,readOnly:replay,replaySnapshot:replay?{key:'SIMULATED-past',revision:0,at:1}:null,onError:error=>errors.push(error),onCreate(){throw Error('No DNA create authorized');}}))));await render();
  const field=(index,name)=>host.nodes.find(node=>node.props['data-partner-index']===index&&node.props['data-partner-field']===name),raw=()=>host.nodes.find(node=>node.props.id==='af-partners'),button=name=>host.nodes.find(node=>node.tag==='button'&&node.props.children===name);
  await run({nodes:()=>host.nodes,arrive:async(id,isCurrent=()=>true)=>{request={id,token:{},isCurrent};await render();},rerender:render,field,raw,button,requests,exports,errors,work,before,checkboxes:()=>host.nodes.filter(node=>node.tag==='input'&&node.props.type==='checkbox').map(node=>node.props.checked),canonical:()=>readWorkspaceToolField(work.id,scope,'partners','[]'),act,changeRaw:async value=>act(async()=>raw().props.onChange({target:{value}})),change:async(index,name,value)=>act(async()=>field(index,name).props.onChange({target:{value}})),unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());service.dispose();actor.retire();delete globalThis[key];if(prior.fetch===undefined)delete globalThis.fetch;else globalThis.fetch=prior.fetch;if(prior.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior.act;}
}
test('actual Panel+real partner leaf share canonical advanced draft with no extra reads, consent or submit',()=>fixture(async f=>{
 assert.ok(f.raw(),'actual existing advanced JSON textarea');const baseline=structuredClone(f.requests),consent=f.checkboxes(),raw='[{"type":"rna","sequence":"ACGU","unknown":9007199254740993}]';assert.ok(consent.length>0,'actual parent consent controls rendered');await f.changeRaw(raw);assert.ok(f.field(0,'sequence'),'actual new partner controls mounted');const node=f.field(0,'sequence');await f.change(0,'sequence','>partner\nac gu');assert.ok(f.field(0,'sequence')===node);assert.equal(f.raw().props.value,f.canonical());assert.ok(f.canonical().includes('9007199254740993'));assert.deepEqual(f.requests,baseline);assert.deepEqual(f.checkboxes(),consent);await f.act(async()=>f.button('New prediction').props.onClick());await f.act(async()=>f.button('Export AlphaFold3 JSON').props.onClick());assert.equal(f.exports.length,1);assert.deepEqual(JSON.parse(f.exports[0][1]).sequences,[{dna:{id:'A',sequence:'ACGT'}},{rna:{id:'B',sequence:'ACGU'}}]);assert.deepEqual(f.requests,baseline);assert.deepEqual(f.checkboxes(),consent);assert.deepEqual(f.errors,[]);assert.deepEqual(f.work,f.before);
}));
test('actual replay panel preserves same editable local partner preparation and offline export only',()=>fixture(async f=>{
 assert.deepEqual(f.requests,[]);await f.changeRaw('[{"type":"protein","sequence":"MPEPTIDE"}]');assert.equal(f.field(0,'sequence').props.disabled,false);await f.change(0,'id','ZZ');await f.act(async()=>f.button('New prediction').props.onClick());await f.act(async()=>f.button('Export AlphaFold3 JSON').props.onClick());assert.deepEqual(JSON.parse(f.exports[0][1]).sequences[1],{protein:{id:'ZZ',sequence:'MPEPTIDE'}});assert.deepEqual(f.requests,[]);assert.deepEqual(f.work,f.before);
},{replay:true}));
test('real parent F13 guard and leaf cleanup reject old Advanced JSON and row callbacks after unmount',()=>fixture(async f=>{
 await f.changeRaw('[{"type":"dna","sequence":"ACGT"}]');const oldRaw=f.raw().props.onChange,oldField=f.field(0,'sequence').props.onChange,before=f.canonical(),reads=structuredClone(f.requests);await f.unmount();oldRaw({target:{value:'[]'}});oldField({target:{value:'TGCA'}});assert.equal(f.canonical(),before);assert.deepEqual(f.requests,reads);assert.deepEqual(f.exports,[]);
}));

test('actual protein panel offers explicit task choices without replacing mounted preparation or reading data',()=>fixture(async f=>{
 const reads=structuredClone(f.requests),raw=f.raw();
 assert.ok(raw,'actual preparation controller and existing canonical partners field mounted');
 assert.ok(f.button('Existing structure'),'explicit task choice missing');
 assert.ok(f.button('Find similar proteins'),'existing scientific action remains independently available');
 assert.ok(f.button('Similarity search'),'explicit similarity task choice missing');
 assert.ok(f.button('New prediction'),'explicit preparation task choice missing');
 await f.act(async()=>f.button('New prediction').props.onClick());
 assert.ok(f.raw()===raw,'task arrival preserves actual mounted field identity');
 assert.deepEqual(f.requests,reads,'task choice performs no lookup, metadata refresh or submission');
 assert.deepEqual(f.work,f.before);
}));

test('real destination provider reveals the exact task without replacing drafts or issuing requests',()=>fixture(async f=>{
 const reads=structuredClone(f.requests),raw=f.raw();await f.changeRaw('[{"type":"rna","sequence":"ACGU"}]');
 await f.arrive('protein.predict');assert.equal(f.button('New prediction').props['aria-pressed'],true);
 assert.ok(f.raw()===raw);assert.equal(f.raw().props.value,'[{"type":"rna","sequence":"ACGU"}]');
 await f.arrive('protein.similarity');assert.equal(f.button('Similarity search').props['aria-pressed'],true);
 await f.arrive('protein.existing',()=>false);assert.equal(f.button('Similarity search').props['aria-pressed'],true,'retired command cannot reveal a task');
 await f.act(async()=>f.button('Existing structure').props.onClick());await f.rerender();
 assert.equal(f.button('Existing structure').props['aria-pressed'],true,'explicit click-only choice survives pending-request rerender');
 assert.ok(f.raw()===raw);assert.deepEqual(f.requests,reads);assert.deepEqual(f.work,f.before);
}));
