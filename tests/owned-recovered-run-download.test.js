import test from 'node:test';
import assert from 'node:assert/strict';
import {ownedResumeFixture} from './helpers/owned-resume-fixture.js';
import {workspaceJSONShape,COMPUTATION_RUN_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {prepareOwnedRecoveredRunDownload} from '../src/owned-recovered-run-download.js';
const nativeFetch=globalThis.fetch.bind(globalThis);
function anchor(){return{tagName:'A',click(){this.requested=true;},removeAttribute(name){delete this[name];},remove(){this.removed=true;}};}
async function fixture(run,{action='optimization',provider=action==='generation'?'local-generation':'original-provider'}={}){
 await ownedResumeFixture(async f=>{
  const record={id:'original-run',workspaceId:'A',userId:'u',action,provider,status:'completed',input:{unknown:['ALL',null],text:'original'},output:{whole:{unchanged:[1,2,3]}},context:{genome:'custom',sequence:'AACCGGTT'},statusHistory:[{status:'unknown',opaque:['KEEP',null]}],recoveryArchive:{preparation:{raw:' {"duplicate":1,"duplicate":2} '}},unknownOriginal:{entire:['retained',null]}};
  const previous=globalThis.fetch;let calls=0;
  globalThis.fetch=async(url,options)=>{
   if(String(url).startsWith('blob:'))return nativeFetch(url,options);
   calls++;assert.equal(url,'/api/workspaces/A/computation-runs/original-run');assert.equal(options.headers['X-BioLens-Owned-Source'],'computation-run-v1');
   const text=JSON.stringify(record);return new Response(text,{headers:{[COMPUTATION_RUN_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});
  };
  try{await run({...f,record,get calls(){return calls;},options:{workspaceId:'A',runId:record.id,action,scope:f.scope,isCurrent:()=>true}});}finally{globalThis.fetch=previous;}
 });
}
for(const action of ['optimization','research','generation'])test('full '+action+' recovered export preserves original archive fields and exact original JSON',()=>fixture(async f=>{
 let download;const before={...f.governor.diagnostics().used};
 try{
  download=await prepareOwnedRecoveredRunDownload(f.options);const node=anchor();assert.equal(download.mount(node),true);assert.equal(download.request(),true);
  assert.equal(node.download,'biolens-run-original-run.json');const url=node.href;
  assert.equal(await(await nativeFetch(url)).text(),JSON.stringify(f.record,null,2));assert.equal(f.calls,1);assert.ok(f.governor.diagnostics().used.retainedBytes>before.retainedBytes);
  download.release();download=null;assert.equal(node.href,undefined);assert.equal(node.download,undefined);assert.equal(node.removed,true);await assert.rejects(nativeFetch(url));assert.deepEqual(f.governor.diagnostics().used,before);
 }finally{download?.release();}
},{action}));
test('failed recovered URL cleanup retains full snapshot backing until successful retry',()=>fixture(async f=>{
 let download;const revoke=URL.revokeObjectURL,before={...f.governor.diagnostics().used};
 try{
  download=await prepareOwnedRecoveredRunDownload(f.options);const node=anchor();download.mount(node);download.request();const held={...f.governor.diagnostics().used};
  URL.revokeObjectURL=()=>{throw Error('native revoke failure');};assert.throws(()=>download.release(),/native revoke failure/);assert.deepEqual(f.governor.diagnostics().used,held);URL.revokeObjectURL=revoke;
  download.release();download=null;assert.deepEqual(f.governor.diagnostics().used,before);
 }finally{URL.revokeObjectURL=revoke;download?.release();}
}));
test('recovered export refuses wrong action and original generation provider',async()=>{
 await fixture(async f=>{const before={...f.governor.diagnostics().used};await assert.rejects(prepareOwnedRecoveredRunDownload({...f.options,action:'research'}),{name:'UnpreparableInputError'});assert.deepEqual(f.governor.diagnostics().used,before);});
 await fixture(async f=>{const before={...f.governor.diagnostics().used};await assert.rejects(prepareOwnedRecoveredRunDownload(f.options),{name:'UnpreparableInputError'});assert.deepEqual(f.governor.diagnostics().used,before);},{action:'generation',provider:'foreign-provider'});
});
test('pre-aborted recovered export performs no GET or serialization',()=>fixture(async f=>{
 const controller=new AbortController();controller.abort();const before={...f.governor.diagnostics().used};await assert.rejects(prepareOwnedRecoveredRunDownload({...f.options,signal:controller.signal}),{name:'AbortError'});assert.equal(f.calls,0);assert.deepEqual(f.governor.diagnostics().used,before);
}));
