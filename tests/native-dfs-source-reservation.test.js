import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {createWorkspacePublicationController} from '../src/workspace-publication-controller.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceSourceReservation} from '../shared/workspace-source-reservation.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const fixture=name=>{const bytes=gunzipSync(readFileSync(new URL('./fixtures/native-large-import-20261031/'+name+'.json.gz',import.meta.url)),{maxOutputLength:10000000});assert.equal(bytes.length,name==='imported'?9827466:2518676);assert.equal(createHash('sha256').update(bytes).digest('hex'),name==='imported'?'a3504f19655477aa82924cbfa1c88aaaaad4b034a5a35cb5915c9dc168016141':'904fa550dc1b27a954783c219b1cc737bcbc3515b600e8d465726adcc413d43e');return JSON.parse(bytes);};
const response=value=>{const body=JSON.stringify(value);return new Response(body,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(body))}});};
test('actual recorded large import constructs all original fields while the D retained prefix remains charged',async()=>{
 const imported=fixture('imported'),prefix=fixture('prefix'),actor=imported.owner,policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:actor}},statusRef={current:{userId:actor}},workRef={current:null},loadRef={current:0},controller=createWorkspacePublicationController({authRef,statusRef,workRef,loadRef,policy:policy.evidence,schedule:()=>Promise.resolve()}),sibling=createGovernedEvidenceResourceLedger({governor,actorId:actor,sessionToken:{},isCurrent:()=>true,capacity:policy.evidence.capacity,foregroundReserve:policy.evidence.foregroundReserve}),previous=globalThis.fetch,abort=new AbortController();let held,pending,posts=0;
 try{
  controller.bindGovernor(governor);globalThis.fetch=async()=>response(prefix);const original=await controller.read('/workspaces/'+prefix.id,{isCurrent:()=>true}),accept=controller.prepareAccept(original);assert.ok(accept);loadRef.current++;workRef.current=original;assert.equal(accept.commit(),true);
  const extra=1341116-governor.diagnostics().used.rowSlots;assert.ok(extra>0);held=sibling.request({key:sibling.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{...zero,rowSlots:extra}});await held.ready;assert.equal(governor.diagnostics().used.rowSlots,1341116);
  const legacy=workspaceSourceReservation(workspaceJSONShape(JSON.stringify(imported)));assert.ok(legacy.reservation.rowSlots+1341116>policy.aggregate.capacity.rowSlots,'Original full-graph scratch reproduces D hold-and-wait');
  let delivered;globalThis.fetch=async(url,options)=>{posts++;assert.equal(url,'/api/workspaces/import');assert.equal(options.headers['X-BioLens-Owned-Source'],'import-v1');delivered=response(imported);return delivered;};
  pending=controller.readDocumentImport({workspace:{id:'captured-original-archive'}},{isCurrent:controller.captureDocumentFunding(),canPublish:()=>true,signal:abort.signal});
  const result=await Promise.race([pending,new Promise(resolve=>setImmediate(()=>resolve(null)))]);assert.ok(result,'Original native import must construct while retained prefix is still held, without requiring its early release');assert.equal(posts,1);assert.deepEqual(result,imported);assert.deepEqual(original,prefix);assert.ok(governor.diagnostics().used.rowSlots>=1341116,'No prefix/other consumer refund to admit the new body');assert.equal(delivered.bodyUsed,true);
  const token=controller.prepareAccept(result);assert.ok(token);loadRef.current++;workRef.current=result;assert.equal(token.commit(),true);assert.deepEqual(workRef.current,imported);
 }finally{abort.abort();if(pending)await pending.catch(()=>{});held?.release();held?.finish();sibling.dispose();controller.retire();globalThis.fetch=previous;governor.dispose();assert.deepEqual(governor.diagnostics().used,zero);}
});
// Count the actual DFS stack's simultaneous ownKeys and frame objects, including
// array length, root container, empty containers, deep paths and wide siblings.
test('native DFS profile bounds actual simultaneous scratch without discounting retained graphs or other profiles',()=>{
 const values=[{},[],{a:[]},Array.from({length:400},(_,i)=>({['key'+i]:[i]})),Array.from({length:20}).reduce(value=>({next:[value]}),{})];
 for(const value of values){const shape=workspaceJSONShape(JSON.stringify(value)),legacy=workspaceSourceReservation(shape),dfs=workspaceSourceReservation(shape,{construction:'native-dfs'});let peakKeys=0,peakFrames=0;const frames=[{value,keys:Reflect.ownKeys(value),index:0}];while(frames.length){peakKeys=Math.max(peakKeys,frames.reduce((sum,frame)=>sum+frame.keys.length,0));peakFrames=Math.max(peakFrames,frames.length);const frame=frames.at(-1);if(frame.index===frame.keys.length){frames.pop();continue;}const child=frame.value[frame.keys[frame.index++]];if(child&&typeof child==='object')frames.push({value:child,keys:Reflect.ownKeys(child),index:0});}const scratch=dfs.reservation.rowSlots-dfs.retained.rowSlots;assert.ok(scratch>=2*peakKeys+4*peakFrames);assert.deepEqual(dfs.retained,legacy.retained);for(const key of ['transientBytes','retainedBytes','keySlots'])assert.equal(dfs.reservation[key],legacy.reservation[key]);assert.deepEqual(workspaceSourceReservation(shape),legacy);}
 const shape={...workspaceJSONShape('{}'),totalOwnKeys:100,maxDepth:Number.MAX_SAFE_INTEGER,maxOwnStringKeys:Number.MAX_SAFE_INTEGER};assert.doesNotThrow(()=>workspaceSourceReservation(shape,{construction:'native-dfs'}),'Saturating H*M must not overflow before min(K,product)');
});
