import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {applyAction} from '../shared/model.js';
import {createPendingActionIdentities} from '../shared/pending-action-identities.js';
import {createSavedWorkspaceReader} from '../src/use-workspace-saved-read.js';
import {createNeverIssuedFailure,markOperationJournalAttempt,markOperationDispatch} from '../shared/never-issued-operation.js';
import {dispatchRecoveryOperation} from '../src/recovery-operation-dispatch.js';
const source=await readFile(new URL('../src/workspace-transport.js',import.meta.url),'utf8'),body=source.slice(source.indexOf('  function action('),source.indexOf('  return {accept,action};'));
function harness({viewer=true,historyIndex=null,owner='owner',roles,gate=Promise.resolve(),successful=false,collaborator=false,failure=false}={}){
 const effects=[],workRef={current:{id:'w',owner,roles:roles??{u:viewer?'viewer':'editor'},revision:0,events:[],state:{genome:'hg38',chrom:'chr1',start:0,sequence:'ACGT',reference:'ACGT',view:{center:2,span:12},annotations:[],tracks:[]}}};
 const queue={current:gate},viewRef={current:{center:2,span:12}},viewDirty={current:false},loadGeneration={current:0};
 const bindings={publicationOwner:null,createNeverIssuedFailure,markOperationJournalAttempt,markOperationDispatch,user:{id:'u'},workRef,historyIndex,state:workRef.current.state,queue,viewRef,viewDirty,loadGeneration,applyAction,splitPresentation:p=>[{},p],setPresentation:p=>effects.push(['presentation',p]),setView:p=>effects.push(['view',p]),setLocalBrowse:p=>effects.push(['browse',p]),fail:p=>effects.push(['error',p]),navigationPreviewRef:{current:null},gestureSamples:{current:[]},submittedActions:{current:new Set()},setPendingActions:()=>{},recordDiagnosticTrigger:()=>{},recoveryJournal:{enqueue:()=>{effects.push(['journal']);throw Error('journal reached');}},api:()=>{effects.push(['HTTP']);throw Error('HTTP reached');}};
 bindings.dispatchRecoveryOperation=dispatchRecoveryOperation;
 bindings.recoveryRetry={current:null};bindings.submittedActions.current=createPendingActionIdentities();
 bindings.statusIdentity={current:{userId:'u',workspaceId:'w'}};
 if(successful){
  bindings.recoveryJournal={enqueue:request=>({request}),remove(){},list:()=>[]};bindings.setRecoveryCount=()=>{};bindings.isSyncPaused=()=>false;
  bindings.accept=workspace=>{effects.push(['accept',workspace.revision,bindings.submittedActions.current.pending]);workRef.current=workspace;};
  bindings.api=async(url,request)=>{
   effects.push(['HTTP',structuredClone(request)]);
   const current=workRef.current,event={...request,revision:current.revision+1},events=[...current.events,event];
   if(collaborator&&request.type==='view')events.push({id:'foreign',type:'rename',revision:event.revision+1,payload:{name:'Foreign'}});
   return {event,workspace:{...current,state:applyAction(current.state,event),revision:events.at(-1).revision,events}};
  };
 }
 let rejectRequest,resolveRequest;
 if(failure){
  bindings.recoveryJournal={enqueue:request=>({request}),remove:request=>effects.push(['journal-remove',request]),update:(...args)=>effects.push(['journal-update',...args]),list:()=>[]};bindings.setRecoveryCount=()=>{};bindings.isSyncPaused=()=>false;
  bindings.setModal=value=>effects.push(['modal',value]);bindings.accept=value=>effects.push(['accept',value]);
  bindings.api=()=>new Promise((resolve,reject)=>{effects.push(['HTTP']);rejectRequest=reject;resolveRequest=resolve;});
 }
 // These permission/error fixtures contain no reserved undo intent.
 bindings.recoveryJournal.admitDirectRequest=()=>({status:'ready'});
 bindings.readSavedWorkspace=createSavedWorkspaceReader({owner:{current:{alive:true}},workRef,statusIdentity:bindings.statusIdentity,loadGeneration,readAccept:()=>bindings.accept,setStatus:value=>effects.push(['read-status',value]),request:url=>bindings.api(url)}).readSavedWorkspace;
 bindings.browsingReference=bindings.state.browsingReference;const action=Function(...Object.keys(bindings),`${body};return action;`)(...Object.values(bindings));return {action,effects,workRef,tracker:bindings.submittedActions.current,loadGeneration,bindings,reject:error=>rejectRequest(error),resolve:value=>resolveRequest(value)};
}
test('actual App action rejects viewer mutations before journal, dispatch and queue; private view/browse preserve construct',async()=>{
 const f=harness(),original=structuredClone(f.workRef.current.state);
 for(const type of ['annotation','updateAnnotation','removeAnnotation','restoreAnnotation','edit','rename','track','batch'])await assert.rejects(f.action(type,{}),/read-only/);
 assert.deepEqual(f.effects,[]);
 await f.action('view',{center:50});await f.action('browse',{genome:'hg38',chrom:'chr2',start:100,end:200,view:{center:150,span:100}});
 assert.deepEqual(f.workRef.current.state,original);assert.equal(f.effects.some(([kind])=>kind==='browse'),true);assert.equal(f.effects.some(([kind])=>['HTTP','journal'].includes(kind)),false);
});
test('viewer historical view respects return-to-live barrier',async()=>{
 const f=harness({historyIndex:2});await assert.rejects(f.action('view',{center:99}),/Return to live/);assert.equal(f.effects.some(([kind])=>kind==='view'),false);
});
test('actual queued action checks a newly revoked permission before journaling or dispatch',async()=>{
 let release;const gate=new Promise(resolve=>release=resolve),f=harness({viewer:false,gate});
 const pending=f.action('updateAnnotation',{id:'a',label:'Draft'});f.workRef.current.roles.u='viewer';release();await assert.rejects(pending,/read-only/);
 assert.equal(f.effects.some(([kind])=>['HTTP','journal'].includes(kind)),false);
 assert.equal(f.tracker.pending,0);assert.equal(f.tracker.size,0);
});
test('server-compatible owner exception and legacy absent role remain writable at preflight',async()=>{
 for(const options of [{owner:'u',roles:{u:'viewer'}},{roles:{}}]){const f=harness(options);await assert.rejects(f.action('updateAnnotation',{id:'a',label:'Draft'}),/journal reached/);assert.equal(f.effects.some(([kind])=>kind==='journal'),true);assert.equal(f.tracker.pending,0);assert.equal(f.tracker.size,0);}
});
test('actual queue metadata advances over its own accepted view while edits preserve their original revision',async()=>{
 let release;const gate=new Promise(resolve=>release=resolve),f=harness({viewer:false,gate,successful:true});
 const view=f.action('view',{center:3}),metadata=f.action('rename',{name:'Renamed'}),edit=f.action('edit',{start:0,end:1,sequence:'T'});
 assert.equal(f.tracker.pending,3);release();await view;assert.equal(f.tracker.size,3,'Own accepted view remains available to queued rebasing');await metadata;await edit;
 const requests=f.effects.filter(([kind])=>kind==='HTTP').map(([,request])=>request);assert.deepEqual(requests.map(request=>request.revision),[0,1,0]);
 assert.equal(f.workRef.current.revision,3);assert.equal(f.tracker.pending,0);assert.equal(f.tracker.size,0);assert.deepEqual(f.effects.at(-1),['accept',3,1],'Last acceptance observes its pending identity before finally releases it');
});
test('actual cancelled navigation/view entry releases its identity without dispatch',async()=>{
 let release;const gate=new Promise(resolve=>release=resolve),f=harness({viewer:false,gate,successful:true});
 const pending=f.action('view',{center:99});f.loadGeneration.current++;release();await pending;assert.equal(f.effects.some(([kind])=>kind==='HTTP'),false);assert.equal(f.tracker.pending,0);assert.equal(f.tracker.size,0);
});
test('actual queue does not mistake collaborator metadata for local identity when advancing revision',async()=>{
 let release;const gate=new Promise(resolve=>release=resolve),f=harness({viewer:false,gate,successful:true,collaborator:true});
 const view=f.action('view',{center:3}),metadata=f.action('rename',{name:'Renamed'});release();await Promise.all([view,metadata]);
 const requests=f.effects.filter(([kind])=>kind==='HTTP').map(([,request])=>request);assert.deepEqual(requests.map(request=>request.revision),[0,0]);assert.equal(f.tracker.size,0);
});
test('actual action error UI follows current owner and presentation intent while durable conflict journal survives',async()=>{
 for(const mode of ['workspace','account','view','browse','durable']){
  const f=harness({viewer:false,failure:true}),type=mode==='view'?'view':mode==='browse'?'browse':'edit';
  const pending=f.action(type,type==='edit'?{start:0,end:1,sequence:'T'}:{center:3},false,type==='browse'?0:null);
  const rejected=assert.rejects(pending,/original failure/);
  await new Promise(resolve=>setImmediate(resolve));assert.ok(f.effects.some(x=>x[0]==='HTTP'));
  if(mode==='workspace')f.workRef.current={...f.workRef.current,id:'other'};
  if(mode==='account')f.bindings.statusIdentity.current.userId='other';
  if(['view','browse','durable'].includes(mode))f.loadGeneration.current++;
  const error=Object.assign(Error('original failure'),{status:409,conflict:{id:'conflict'},workspace:{id:'w',revision:1}});f.reject(error);await rejected;
  if(type==='edit')assert.equal(f.effects.filter(x=>x[0]==='journal-update').length,1,'Original durable failure remains retained');
  const visible=mode==='durable';assert.equal(f.effects.some(x=>x[0]==='error'),visible,mode);assert.equal(f.effects.some(x=>x[0]==='modal'),visible,mode);
  assert.equal(f.effects.some(x=>x[0]==='accept'),!['workspace','account'].includes(mode),'Canonical server truth is not discarded solely because presentation changed');
  assert.equal(f.tracker.pending,0);
 }
});
test('actual queued account switch rejects before journal or HTTP without discarding an original draft',async()=>{
 let release;const f=harness({viewer:false,successful:true,gate:new Promise(resolve=>{release=resolve;})}),originalDraft={label:'Keep original draft'};let journals=0;
 f.bindings.recoveryJournal.enqueue=()=>{journals++;throw Error('must not journal');};const p=f.action('updateAnnotation',{id:'a',...originalDraft}),rejected=assert.rejects(p,/Account switched/);
 f.bindings.statusIdentity.current.userId='new';release();await rejected;assert.equal(journals,0);assert.equal(f.effects.some(x=>x[0]==='HTTP'),false);assert.deepEqual(originalDraft,{label:'Keep original draft'});assert.equal(f.tracker.pending,0);
});
test('actual successful durable ACK retains journal removal but never reconciles another actor or workspace',async()=>{
 for(const mode of ['account','workspace']){
  const f=harness({viewer:false,failure:true}),p=f.action('edit',{start:0,end:1,sequence:'T'});await new Promise(resolve=>setImmediate(resolve));
  if(mode==='account')f.bindings.statusIdentity.current.userId='new';else f.workRef.current={...f.workRef.current,id:'other'};
  f.resolve({workspace:{id:'w',revision:1},event:{id:'accepted'}});await p;assert.equal(f.effects.filter(x=>x[0]==='journal-remove').length,1);assert.equal(f.effects.some(x=>x[0]==='accept'),false);assert.equal(f.tracker.pending,0);
 }
});
test('actual compact metadata-gap refresh rechecks actor and workspace after awaited GET',async()=>{
 for(const mode of ['account','workspace']){
  const f=harness({viewer:false,failure:true}),p=f.action('view',{center:3});await new Promise(resolve=>setImmediate(resolve));
  f.resolve({revision:5,event:{id:'gap',revision:5}});await new Promise(resolve=>setImmediate(resolve));assert.equal(f.effects.filter(x=>x[0]==='HTTP').length,2);
  if(mode==='account')f.bindings.statusIdentity.current.userId='new';else f.workRef.current={...f.workRef.current,id:'other'};
  f.resolve({id:'w',revision:5});await p;assert.equal(f.effects.some(x=>x[0]==='accept'),false);assert.equal(f.tracker.pending,0);
 }
});
