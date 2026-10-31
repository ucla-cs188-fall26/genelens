import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState,applyAction} from '../shared/model.js';
import {validateProjectBundle} from '../shared/import-format.js';
import {activateWorkspaceFieldActor,workspaceFieldStore} from '../src/workspace-field-owner.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
const require=createRequire(import.meta.url),url=new URL('../src/MotifAnnotationBatch.jsx',import.meta.url);
let child=await readFile(url,'utf8');
child=child.replace(/from\s+(['"])([^'"]+)\1/g,(_all,_quote,path)=>'from '+JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href));
child+='\nfunction capture(type,props,...children){const node={type,props:props||{},children:children.flat(Infinity)};if(type==="section"&&props?.["aria-label"]==="Motif annotation preparation")globalThis.__providerUI.motifRendered=node;return node;}';
// Original child runs in its own React hook owner. Its section capture proves
// actual child execution; this controlled host does not claim browser DOM/focus.
const {code}=await transform(child,{loader:'jsx',format:'esm',jsxFactory:'capture'}),childURL='data:text/javascript;base64,'+Buffer.from(code).toString('base64');
const copy='Recorded motif preview unavailable. Inspect the full result or export the original record.';
for(const [index,{name,hits,valid}]of [
 {name:'object matches',hits:{original:17},valid:false},
 {name:'string matches',hits:'original diagnostic',valid:false},
 {name:'null row',hits:[null],valid:false},
 {name:'empty matches',hits:[],valid:true},
 {name:'original match',hits:[{start:0,end:3,strand:'+',unknown:{original:17}}],valid:true},
].entries())test('accepted motif '+name+' stays readable through original Saved parent and real annotation child',async()=>{
 const actor='motif-shape-actor-'+index,workspaceId='motif-shape-work-'+index,input={sequence:'AACCGGTT',pattern:'AAC'},result={status:'SIMULATED stored motif '+index,pattern:'AAC',hits,unknown:{original:[null,17,false]}},manifest={id:'motif-shape-run-'+index,module:'motif',inputs:input},record={id:manifest.id,kind:'motif',input,result,manifest};
 const state={...applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'SIMULATED-motif-shape',start:0,sequence:'AACCGGTT',tracks:[]}}),analyses:[record]},imported=validateProjectBundle(JSON.parse(JSON.stringify({state,initial:state,events:[],revision:0})));
 assert.deepEqual(imported.state.analyses[0],record,'actual importer accepts and retains original unknown result');
 const original=imported.state.analyses[0],downloads=[],requests=[],draft='{ "private partial":';const prior=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
 activateWorkspaceFieldActor(actor);workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'optimization','kind','motif'),'motif');
 try{await mountedProviderUI('OptimizationPanel.jsx',{workspaceId,actorId:actor,annotationUserId:actor,state:imported.state,onRecord(){assert.fail('No computation or record on inspection');},onError(message){assert.fail(message);}},
 {realWorkspaceFields:true,jsxModules:{'./MotifAnnotationBatch.jsx':childURL},renderFunctions:['MotifAnnotationBatch'],api:async(path,body)=>{requests.push({path,body});assert.equal(body,undefined);return path.endsWith('/computation-policies')?{runs:[]}:[];},download:(...args)=>downloads.push(args),useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async ui=>{
  const editor=()=>ui.find(node=>node.type==='textarea'&&node.props.id==='solver-input');await ui.act(async()=>editor().props.onChange({target:{value:draft}}));
  const saved=ui.find(node=>node.type==='button'&&text(node).includes(result.status));assert.ok(saved);await ui.act(async()=>saved.props.onClick({currentTarget:null}));
  assert.equal(editor().props.readOnly,true);assert.deepEqual(JSON.parse(editor().props.value),input);
  if(valid){assert.equal(ui.find(node=>node.props?.role==='status'&&text(node)===copy),undefined);assert.ok(ui.state.motifRendered,'the genuine child executed and returned its original section');assert.ok(ui.find(node=>node.type==='p'&&text(node).replace(/\s+/g,' ').trim()===hits.length+' motif matches on both strands.'));}
  else{assert.ok(ui.find(node=>node.props?.role==='status'&&text(node)===copy));assert.equal(ui.find(node=>node.type==='section'&&node.props['aria-label']==='Motif annotation preparation'),undefined);}
  assert.ok(ui.find(node=>node.type?.name==='ToolResultDisclosure'&&node.props.value===original.result),'original full-result boundary retained, disclosure DOM separately qualified');
  await ui.act(async()=>ui.find(node=>node.props?.['aria-label']==='Export solution').props.onClick());assert.deepEqual(JSON.parse(downloads[0][1]).result,result);
  await ui.act(async()=>ui.find(node=>node.type==='button'&&text(node)==='Return to current draft').props.onClick());assert.equal(editor().props.value,draft);assert.deepEqual(imported.state.analyses[0],record);assert.ok(requests.every(request=>request.body===undefined));
 });}finally{activateWorkspaceFieldActor(null);if(prior===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior;}
});
