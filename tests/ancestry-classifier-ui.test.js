import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {tools,examples} from '../shared/examples.js';
import {workspaceFieldStore,activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
const source=await readFile(new URL('../src/OptimizationPanel.jsx',import.meta.url),'utf8');
const callback=source.slice(source.indexOf('  async function useClassifierGenotypes()'),source.indexOf('  async function useRegion()'));
const draftWritableExpression=source.match(/const draftWritable=(.*);/)[1];
let serial=0;
function harness(pack){activateWorkspaceFieldActor('classifier-callback-'+(++serial));const epoch=workspaceFieldStore.actorVersion();let input='original',errors=[];const env={workspaceFieldStore,inspectionEntry:workspaceFieldStore.acquire('classifier-callback-fixture','optimization','recordInspection',null),draftKind:'ancestry-classifier',ownsDispatch:()=>workspaceFieldStore.actorAvailable()&&workspaceFieldStore.actorVersion()===epoch,readOnly:false,kind:'ancestry-classifier',compactRequestKey:'sample-model-A',classifierPreparationKeyRef:{current:'sample-model-A'},classifierPreparation:{status:'prepared',input:{raw:'declared'}},classifierMetadata:{},classifierScope:{current:'live-owner'},classifierChoice:{current:0},packClassifierInput:pack,importJson:{invalidate(){}},importAncestryPanel:{invalidate(){}},setInspecting(){},binding:{edit:value=>{input=value;}},onError:value=>errors.push(value)};env.draftWritable=Function(...Object.keys(env),'return '+draftWritableExpression)(...Object.values(env));return {env,invoke:()=>Function(...Object.keys(env),callback+';return useClassifierGenotypes;')(...Object.values(env))(),get input(){return input;},errors};}
test.after(()=>activateWorkspaceFieldActor(null));

for(const phase of ['entry','completion','error'])test(`actual classifier preparation callback respects real actor epoch at ${phase}`,async()=>{
 let resolve,reject,packs=0,invalidations=0;const pending=new Promise((yes,no)=>{resolve=yes;reject=no;}),h=harness(()=>{packs++;return pending;});h.env.importJson.invalidate=()=>invalidations++;h.env.importAncestryPanel.invalidate=()=>invalidations++;
 if(phase==='entry'){activateWorkspaceFieldActor('replacement-before-pack');resolve({dosages:[0,1,3]});await h.invoke();assert.equal(packs,0,'Retired actor must not start private genotype packing');}
 else{const operation=h.invoke();activateWorkspaceFieldActor('replacement-during-pack');if(phase==='error')reject(new Error('Private old actor packing error'));else resolve({dosages:[0,1,3]});await operation;assert.equal(packs,1);}
 assert.equal(invalidations,0,'Retired completion must not invalidate the replacement actor input choices');assert.deepEqual(h.errors,[],'Private old actor errors must not appear after replacement');
});
test('catalog exposes separate classifier without fabricating a genotype sample',()=>{
 assert.ok(tools.some(([kind])=>kind==='ancestry-classifier'));assert.ok(tools.some(([kind])=>kind==='ancestry'));assert.equal(examples['ancestry-classifier'].sample,'');assert.deepEqual(examples['ancestry-classifier'].genotypes,[]);
});
test('production metadata effect makes no live request during historical replay',async()=>{
 const {createRequire}=await import('node:module'),{parse}=createRequire(import.meta.url)('@babel/parser'),effects=[];function visit(node){if(!node||typeof node!=='object')return;if(node.type==='CallExpression'&&node.callee?.name==='useEffect'&&source.slice(node.start,node.end).includes("api('/ancestry/classifier')"))effects.push(node);for(const value of Object.values(node))if(value&&typeof value==='object')Array.isArray(value)?value.forEach(visit):visit(value);}visit(parse(source,{sourceType:'module',plugins:['jsx']}));assert.equal(effects.length,1);const effect=source.slice(effects[0].start,effects[0].end);let requests=0;
 const invoke=readOnly=>{const owner={};return Function('useEffect','readOnly','draftKind','api','classifierReadOwner','committedClassifierRead','classifierRequest','setClassifierRead','classifierRetry',effect)(callback=>callback(),readOnly,'ancestry-classifier',async()=>{requests++;return {};},owner,{current:owner},{current:null},()=>{},0);};
 invoke(true);await Promise.resolve();assert.equal(requests,0);
 invoke(false);await Promise.resolve();assert.equal(requests,1);
});
test('actual preparation callback preserves latest manual choice, replay/owner switch and unmount',async()=>{
 for(const invalidate of [env=>env.classifierChoice.current++,env=>env.classifierScope.current='history-owner',env=>env.classifierScope.current=null,env=>env.classifierPreparationKeyRef.current='sample-model-B']){
  let release;const pending=new Promise(resolve=>release=resolve),mounted=harness(()=>pending),operation=mounted.invoke();invalidate(mounted.env);release({dosages:[0,1,3]});await operation;assert.equal(mounted.input,'original');assert.deepEqual(mounted.errors,[]);
 }
 const current=harness(async()=>({encoding:'ordered-dosages',dosages:[0,1,3]}));await current.invoke();assert.equal(current.input,'{"encoding":"ordered-dosages","dosages":[0,1,3]}');
 const replay=harness(async()=>{throw Error('must not pack');});replay.env.readOnly=true;await replay.invoke();assert.equal(replay.input,'original');assert.deepEqual(replay.errors,[]);
});
