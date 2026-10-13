import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {tools,examples} from '../shared/examples.js';
const source=await readFile(new URL('../src/OptimizationPanel.jsx',import.meta.url),'utf8');
const callback=source.slice(source.indexOf('  async function useClassifierGenotypes()'),source.indexOf('  async function useRegion()'));
function harness(pack){let input='original',errors=[];const env={readOnly:false,kind:'ancestry-classifier',compactRequestKey:'sample-model-A',classifierPreparationKeyRef:{current:'sample-model-A'},classifierPreparation:{status:'prepared',input:{raw:'declared'}},classifierMetadata:{},classifierScope:{current:'live-owner'},classifierChoice:{current:0},packClassifierInput:pack,importJson:{invalidate(){}},importAncestryPanel:{invalidate(){}},setInspecting(){},binding:{edit:value=>{input=value;}},onError:value=>errors.push(value)};return {env,invoke:()=>Function(...Object.keys(env),callback+';return useClassifierGenotypes;')(...Object.values(env))(),get input(){return input;},errors};}
test('catalog exposes separate classifier without fabricating a genotype sample',()=>{
 assert.ok(tools.some(([kind])=>kind==='ancestry-classifier'));assert.ok(tools.some(([kind])=>kind==='ancestry'));assert.equal(examples['ancestry-classifier'].sample,'');assert.deepEqual(examples['ancestry-classifier'].genotypes,[]);
});
test('production metadata effect makes no live request during historical replay',async()=>{
 const effect=source.split(/\r?\n/).find(line=>line.includes("api('/ancestry/classifier')"));let requests=0;
 const invoke=readOnly=>Function('useEffect','readOnly','kind','api','setClassifierMetadata','setClassifierError',effect)(callback=>callback(),readOnly,'ancestry-classifier',async()=>{requests++;return {};},()=>{},()=>{});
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
