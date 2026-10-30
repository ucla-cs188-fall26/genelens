import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../src/api.js';
import {initialState,applyAction} from '../shared/model.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {createWorkspacePublicationOwner,workspacePublicationScope} from '../src/owned-workspace-publication.js';
import {prepareOwnedSavedRunSession} from '../src/owned-recorded-run-session.js';
import {prepareOwnedRecordedDownload} from '../src/owned-recorded-download.js';
import {prepareOwnedPrivateRunDownload} from '../src/owned-private-run-download.js';
import {workspaceFieldStore as privateStore} from '../src/workspace-field-owner.js';

const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
async function fixture(run,{research=false}={}){
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),workRef={current:{id:'A'}},authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},loadRef={current:0};
 const owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground',schedule:()=>Promise.resolve()}),scope=workspacePublicationScope(owner),previous=globalThis.fetch;
 let cap,session;
 try{
  const initial=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'fixture',start:100,sequence:'AACCGGTT',tracks:[]}}),input={sequence:initial.sequence,unknown:{exact:['all',null]}},result={unknown:{complete:['retained',null]}},kind=research?'metabolic':'motif';
  const manifest=finishAnalysisRun(await createAnalysisRun({module:kind,...(research?{scope:'scenario'}:{}),input,state:initial,workspaceId:'A'}),'completed',{output:result}),event={id:'record',revision:1,userId:'u',type:research?'research':'analysis',payload:{kind,input:manifest.inputs,manifest,result}},raw={id:'A',owner:'u',members:['u'],roles:{u:'owner'},revision:1,initial,state:applyAction(initial,event),events:[event]};
  globalThis.fetch=async(...args)=>{if(String(args[0]).startsWith('blob:'))return previous(...args);const text=JSON.stringify(raw);return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};
  cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true});const work=await api('/workspaces/A',undefined,{workspacePublication:cap}),accept=owner.prepareAccept(work);workRef.current=work;assert.equal(accept.commit(),true);owner.finishRead(cap);cap=null;
  const row=work.state[research?'researchRuns':'analyses'][0];session=await prepareOwnedSavedRunSession(row,work,{scope,owner:{},isCurrent:()=>true});session.completePublication();
  await run({scope,session,owner,governor,row});
 }finally{if(cap)owner.finishRead(cap);session?.release();owner.retire();governor.dispose();globalThis.fetch=previous;assert.deepEqual(governor.diagnostics().used,zero);}
}
function link(){
 const events=[],attributes=new Map();let fail=false;
 const anchor={tagName:'A',click(){events.push('request');},removeAttribute(name){events.push('clear:'+name);attributes.delete(name);},remove(){events.push('remove');if(fail)throw Error('actual consumer cleanup failed');},set href(value){attributes.set('href',value);},get href(){return attributes.get('href');},set download(value){attributes.set('download',value);},get download(){return attributes.get('download');}};
 return {anchor,events,get fail(){return fail;},set fail(value){fail=value;}};
}

for(const research of [false,true])test('private '+(research?'research':'optimization')+' export reads protected original output without changing selection or raw draft',()=>fixture(async f=>{
 const panel=research?'research':'optimization',kind=f.row.kind,raw=' {"unfinished": [',name=research?kind+'-result.json':'biolens-'+kind+'.json';let download;
 privateStore.activateActor('u');
 try{
  privateStore.set(privateStore.acquire('A',panel,'kind',kind),kind);
  for(const [field,value]of [['input',raw],['runManifest',f.row.manifest],['result',f.row.result],['resultInput',f.row.input]])privateStore.set(privateStore.acquire('A',panel+':tool:'+kind,field,value),value);
  const before={...f.governor.diagnostics().used},selected=privateStore.recordedSelection(),originalFetch=globalThis.fetch;
  download=await prepareOwnedPrivateRunDownload({workspaceId:'A',panel,kind,scope:f.scope,name,isCurrent:()=>true});
  const dom=link();assert.equal(download.mount(dom.anchor),true);assert.equal(download.request(),true);
  const packet=JSON.parse(await(await originalFetch(dom.anchor.href)).text());
  assert.deepEqual(packet,research?{manifest:f.row.manifest,input:f.row.input,result:f.row.result}:{kind:f.row.manifest.module||kind,input:f.row.input,result:f.row.result,manifest:f.row.manifest});
  assert.equal(dom.anchor.download,name);assert.equal(privateStore.recordedSelection(),selected);assert.equal(privateStore.inspectDeclaredField('A',panel+':tool:'+kind,'input').value,raw);
  assert.ok(f.governor.diagnostics().used.retainedBytes>before.retainedBytes);
  assert.equal(f.governor.diagnostics().used.transientBytes,before.transientBytes,'completed export does not retain abandoned session-publication scratch');
  const held={...f.governor.diagnostics().used};dom.fail=true;assert.throws(()=>download.release(),/actual consumer cleanup failed/);assert.deepEqual(f.governor.diagnostics().used,held,'failed private export cleanup retains the complete source and permission chain');dom.fail=false;
  download.release();download=null;assert.deepEqual(f.governor.diagnostics().used,before);
 }finally{download?.release();privateStore.activateActor(null);}
},{research}));

test('private export waiting for capacity cancels on actual publication-owner retirement without a caller abort',()=>fixture(async f=>{
 privateStore.activateActor('u');let blocker,pending,download;const create=URL.createObjectURL;let urls=0;
 try{
  const kind=f.row.kind;privateStore.set(privateStore.acquire('A','optimization','kind',kind),kind);
  for(const [field,value]of [['runManifest',f.row.manifest],['result',f.row.result],['resultInput',f.row.input]])privateStore.set(privateStore.acquire('A','optimization:tool:'+kind,field,value),value);
  const diagnostics=f.scope.ledger.diagnostics();blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{readers:0,transientBytes:diagnostics.capacity.transientBytes-diagnostics.used.transientBytes,retainedBytes:0,rowSlots:0,keySlots:0}});await blocker.ready;
  URL.createObjectURL=blob=>{urls++;return create(blob);};
  pending=prepareOwnedPrivateRunDownload({workspaceId:'A',panel:'optimization',kind,scope:f.scope,name:'private.json',isCurrent:()=>true});pending.then(value=>{download=value;},()=>{});await new Promise(setImmediate);
  assert.ok(f.scope.ledger.diagnostics().waiting>0);f.owner.retire();await assert.rejects(pending,{name:'AbortError'});pending=null;assert.equal(urls,0);
 }finally{f.owner.retire();if(pending)await pending.then(value=>{download=value;},()=>{});download?.release();blocker?.release();blocker?.finish();URL.createObjectURL=create;privateStore.activateActor(null);}
}));

for(const artifact of ['input','solution','research'])test('recorded '+artifact+' retains exact bytes and filename through link cleanup',()=>fixture(async f=>{
 const baseline={...f.governor.diagnostics().used},name=artifact==='research'?'metabolic-result.json':artifact==='input'?'original-input.json':'biolens-motif.json',expected=artifact==='input'?f.session.value.input:JSON.stringify(artifact==='solution'?{kind:f.row.manifest.module,input:f.row.input,result:f.row.result,manifest:f.row.manifest}:{manifest:f.row.manifest,input:f.row.input,result:f.row.result},null,2);
 const download=await prepareOwnedRecordedDownload(f.session.value,{scope:f.scope,artifact,name,isCurrent:()=>true}),consumer=link();
 try{
  assert.ok(f.governor.diagnostics().used.retainedBytes>baseline.retainedBytes);assert.equal(download.mount(consumer.anchor),true);assert.equal(download.mount(consumer.anchor),true,'the same actual link may be registered again without another request');assert.throws(()=>download.mount(link().anchor),/already mounted/);assert.equal(consumer.anchor.download,name);
  assert.equal(await (await fetch(consumer.anchor.href)).text(),expected);assert.equal(download.request(),true);assert.equal(download.request(),false,'one prepared consumer makes only its original request');
  assert.ok(f.governor.diagnostics().used.retainedBytes>baseline.retainedBytes,'request alone cannot refund the download');
  download.release();assert.equal(consumer.anchor.href,undefined);assert.equal(consumer.anchor.download,undefined,'detaching a link cannot retain its funded filename');assert.deepEqual(consumer.events,['request','clear:href','clear:download','remove']);assert.deepEqual(f.governor.diagnostics().used,baseline);assert.equal(download.isCurrent(),false);
 }finally{download.release();}
},{research:artifact==='research'}));

test('failed actual link cleanup keeps export backing charged until successful retry',()=>fixture(async f=>{
 const baseline={...f.governor.diagnostics().used},download=await prepareOwnedRecordedDownload(f.session.value,{scope:f.scope,artifact:'solution',name:'original.json',isCurrent:()=>true}),consumer=link();
 try{download.mount(consumer.anchor);const held={...f.governor.diagnostics().used};consumer.fail=true;assert.throws(()=>download.release(),/consumer cleanup failed/);assert.deepEqual(f.governor.diagnostics().used,held);consumer.fail=false;download.release();assert.deepEqual(f.governor.diagnostics().used,baseline);}finally{consumer.fail=false;download.release();}
}));

test('URL revoke failure keeps the prepared packet owned and retryable after link removal',()=>fixture(async f=>{
 const baseline={...f.governor.diagnostics().used},download=await prepareOwnedRecordedDownload(f.session.value,{scope:f.scope,artifact:'input',name:'original.json',isCurrent:()=>true}),consumer=link(),revoke=URL.revokeObjectURL;
 try{download.mount(consumer.anchor);const held={...f.governor.diagnostics().used};URL.revokeObjectURL=()=>{throw Error('revoke failed');};assert.throws(()=>download.release(),/revoke failed/);assert.equal(consumer.anchor.href,undefined);assert.deepEqual(f.governor.diagnostics().used,held);URL.revokeObjectURL=revoke;download.release();assert.deepEqual(f.governor.diagnostics().used,baseline);}finally{URL.revokeObjectURL=revoke;download.release();}
}));

test('recorded download refuses a copied session and does not request a stale mounted link',()=>fixture(async f=>{
 const options={scope:f.scope,artifact:'solution',name:'original.json',isCurrent:()=>true};await assert.rejects(prepareOwnedRecordedDownload({...f.session.value},options),{name:'UnpreparableInputError'});
 let current=true;const download=await prepareOwnedRecordedDownload(f.session.value,{...options,isCurrent:()=>current}),consumer=link();try{download.mount(consumer.anchor);current=false;assert.equal(download.request(),false);assert.deepEqual(consumer.events,[]);}finally{download.release();}
}));

test('retiring the source does not refund a captured download before its actual link consumer cleanup',()=>fixture(async f=>{
 const download=await prepareOwnedRecordedDownload(f.session.value,{scope:f.scope,artifact:'solution',name:'original.json',isCurrent:()=>true}),consumer=link();
 try{
  download.mount(consumer.anchor);download.request();f.session.release();f.owner.retire();f.governor.dispose();
  assert.equal(download.isCurrent(),false);assert.equal(download.request(),false);assert.ok(f.governor.diagnostics().used.retainedBytes>0);
  download.release();assert.equal(consumer.anchor.href,undefined);assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{download.release();}
}));

test('queued export capacity cancels before Blob URL creation without releasing other work',()=>fixture(async f=>{
 const controller=new AbortController(),create=URL.createObjectURL;let pending,download,blocker,urls=0,ordinaryPeak=0;
 try{
  URL.createObjectURL=blob=>{urls++;ordinaryPeak=Math.max(ordinaryPeak,f.scope.ledger.diagnostics().used.transientBytes);return create(blob);};
  const ordinary=await prepareOwnedRecordedDownload(f.session.value,{scope:f.scope,artifact:'input',name:'x.json',isCurrent:()=>true});ordinary.release();assert.equal(urls,1);urls=0;
  const diagnostics=f.scope.ledger.diagnostics();
  blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{readers:0,transientBytes:diagnostics.capacity.transientBytes-diagnostics.used.transientBytes-ordinaryPeak-128000,retainedBytes:0,rowSlots:0,keySlots:0}});await blocker.ready;
  pending=prepareOwnedRecordedDownload(f.session.value,{scope:f.scope,artifact:'input',name:'x'.repeat(200000)+'.json',signal:controller.signal,isCurrent:()=>true});
  pending.then(value=>{download=value;},()=>{});await new Promise(setImmediate);
  assert.ok(f.scope.ledger.diagnostics().waiting>0);assert.equal(urls,0);
  controller.abort();await assert.rejects(pending,{name:'AbortError'});pending=null;
 }finally{controller.abort();if(pending)await pending.then(value=>{download=value;},()=>{});download?.release();URL.createObjectURL=create;blocker?.release();blocker?.finish();}
}));

test('the original filename retained by the anchor has its own accounting before mounting',()=>fixture(async f=>{
 let short,long;
 try{
  short=await prepareOwnedRecordedDownload(f.session.value,{scope:f.scope,artifact:'input',name:'x.json',isCurrent:()=>true});short.mount(link().anchor);const ordinary=f.governor.diagnostics().used.retainedBytes;short.release();
  long=await prepareOwnedRecordedDownload(f.session.value,{scope:f.scope,artifact:'input',name:'x'.repeat(200000)+'.json',isCurrent:()=>true});long.mount(link().anchor);
  assert.ok(f.governor.diagnostics().used.retainedBytes>ordinary,'a large original filename must not be an uncharged anchor copy');
 }finally{short?.release();long?.release();}
}));
