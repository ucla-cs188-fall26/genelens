import {workspaceHasMember} from '../shared/workspace-membership.js';
import {ownedWorkspaceActionProtocol,ownedWorkspaceEventProtocol} from '../shared/owned-workspace-action-protocol.js';
import {isWorkspaceSourceRetirement,preservesOwnedAuthContinuity,createWorkspacePublicationOwner,workspacePublicationScope,readOwnedWorkspacePublication,readOwnedWorkspaceHistorySource,readOwnedPrivateWorkspaceHistorySource,readOwnedWorkspaceNavigationSource,readOwnedCurrentNavigationBodySource,hasOwnedCurrentNativeMetadataParent,isWorkspacePublicationCandidate} from './owned-workspace-publication.js';
import {createSavedWorkspaceRequest} from './saved-workspace-request.js';
import {api as requestWorkspaceAPI} from './api.js';
import {ownedEventReadPath,ownedNextEventReadPath} from '../shared/owned-event-read-path.js';

const own=Object.getOwnPropertyDescriptor;
const holdsJournalResponse=entry=>own(entry??{},'retainUntilConsumed')?.value===true;
const abort=()=>new DOMException('Workspace publication session retired.','AbortError');
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});promise.catch(()=>{});return {promise,resolve,reject};}
function wait(value,signal){
 const observed=Promise.resolve(value);if(signal?.aborted){observed.catch(()=>{});return Promise.reject(abort());}
 return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal?.addEventListener('abort',stop,{once:true});observed.then(result=>{signal?.removeEventListener('abort',stop);signal?.aborted?reject(abort()):resolve(result);},error=>{signal?.removeEventListener('abort',stop);reject(error);});});
}

// One committed App mount, actual auth refs, and the SAME aggregate governor.
// No source object registration: only the original native API producer can mint
// candidates. Source support remains separately work/load/member qualified.
export function createWorkspacePublicationController({authRef,statusRef,workRef,loadRef,policy,schedule,workQuantum}={}){
 let alive=true,binding=null,gate=deferred(),currentOwner=null,epoch={},presentationAuth=null;
 const caps=new Map(),staged=new Map(),publications=new Set(),pendingLoadScopes=new Set();
 const sessionCurrent=(auth,actor)=>alive&&authRef.current===auth&&auth?.phase==='verified'&&auth.userId===actor&&statusRef.current?.userId===actor;
 // One weak, data-free identity of an actually accepted session. Unreadable
 // source data is not evidence that the private presentation changed owners.
 // Keep this across retireSession: auth retirement precedes authRef replacement.
 function acceptPresentationContext(context){
  if(currentOwner!==context||!sessionCurrent(context.auth,context.auth.userId))return false;
  const changed=presentationAuth!==null&&presentationAuth.deref()!==context.auth;
  if(presentationAuth===null||changed)presentationAuth=new WeakRef(context.auth);
  return changed;
 }
 function closeCap(cap){const entry=caps.get(cap);if(!entry)return;caps.delete(cap);if(entry.workspace)staged.delete(entry.workspace);entry.owner.finishRead(cap);}
 // Returned journal aliases lose permission immediately, but their consumer owns cleanup.
 function retireSession(preserveAuth){for(const attempt of pendingLoadScopes)if(attempt.auth!==preserveAuth)attempt.controller.abort();for(const [cap,entry]of [...caps])if(!holdsJournalResponse(entry)||!entry.workspace)closeCap(cap);currentOwner?.owner.retire();currentOwner=null;}
 function retire(){if(!alive)return;alive=false;epoch={};retireSession();binding=null;gate.reject(abort());}
 function whenForegroundIdle(listener){if(typeof listener!=='function')throw TypeError('Foreground observation callback required.');const channel=binding?.governor.foregroundDemand;let done=false,unsubscribe;const check=()=>{if(done||channel?.getSnapshot().blocked===true)return;done=true;unsubscribe?.();listener();};if(channel){unsubscribe=channel.subscribe(check);if(done)unsubscribe();}else check();return()=>{done=true;unsubscribe?.();};}
 async function ownerFor({signal,isCurrent}){
  const auth=authRef.current,actor=auth?.userId,opening=epoch;
  const current=()=>epoch===opening&&sessionCurrent(auth,actor)&&isCurrent()===true&&epoch===opening&&sessionCurrent(auth,actor);
  if(!current())throw abort();const parent=await wait(gate.promise,signal);if(!current()||binding!==parent)throw abort();
  if(currentOwner?.auth!==auth){retireSession(auth);if(!current())throw abort();currentOwner={auth,owner:createWorkspacePublicationOwner({actorId:actor,sessionToken:{},authRef,statusRef,workRef,loadRef,governor:parent.governor,policy,priority:'foreground',retainTransportBytes:true,...(schedule?{schedule}:{}),...(workQuantum?{workQuantum}:{})})};}
  return {owner:currentOwner.owner,current};
 }
 async function beginRead({workspaceId,isCurrent,signal,retainIdenticalCurrent=false,readFollowing,fromRevision,workspaceChoice=false}={}){
  if(typeof isCurrent!=='function')throw TypeError('Actual captured workspace read scope required.');
  const original=await ownerFor({signal,isCurrent}),cap=await original.owner.beginRead({workspaceId,isCurrent:original.current,signal,retainIdenticalCurrent,readFollowing,fromRevision,workspaceChoice});
  if(!original.current()){original.owner.finishRead(cap);throw abort();}caps.set(cap,{owner:original.owner,workspace:null});return cap;
 }
 function hasPendingSourceAction(id,actor,type){if(!ownedWorkspaceEventProtocol(type)||!sessionCurrent(currentOwner?.auth,actor))return false;for(const [cap,entry]of caps)if((entry.kind===type||entry.kind==='retained-undo')&&entry.actionId===id&&entry.actor===actor&&entry.owner.hasPendingAction(cap))return true;return false;}
 function finishSourceAction(workspace,id,actor,type){const saved=staged.get(workspace);if((saved?.entry.kind==='committed-event-read'||saved?.entry.kind==='retained-undo'||ownedWorkspaceActionProtocol(saved?.entry.kind)))closeCap(saved.cap);for(const [cap,entry]of [...caps])if(own(entry,'gapAck')?.value===true&&entry.actionId===id&&entry.actor===actor&&entry.kind===type){entry.owner.handoffGapResponse(cap);closeCap(cap);}}
 async function readTypedAction(workspace,request,{isCurrent,signal,readFollowing}={},type){
  const protocol=ownedWorkspaceActionProtocol(type);if(!protocol)throw Object.assign(Error('Owned workspace action protocol is unavailable.'),{name:'UnpreparableInputError'});
  const original=await ownerFor({isCurrent,signal});let cap,retained=false;
  try{cap=await original.owner[protocol.begin]({workspace,request,isCurrent:original.current,signal,readFollowing});const entry={owner:original.owner,workspace:null,kind:type,actionId:request.id,actor:authRef.current.userId};caps.set(cap,entry);
   const ack=await requestWorkspaceAPI('/workspaces/'+workspace.id+'/events',request,{workspacePublication:cap,...(signal?{signal}:{})});if(!original.current())throw abort();const nativeRevision=own(ack,'revision')?.value;
   if(protocol.mode==='compact'&&Number.isSafeInteger(nativeRevision)&&nativeRevision>workspace.revision+1){original.owner.retainGapResponse(cap,ack);entry.gapAck=true;retained=true;return ack;}
   const next=await original.owner[protocol.prepare](cap,ack);if(!original.current())throw abort();entry.workspace=next;staged.set(next,{cap,entry});retained=true;return Object.freeze({...ack,workspace:next});
  }catch(error){if(cap&&error?.workspace){if(original.current()&&isWorkspacePublicationCandidate(error.workspace,cap)){const entry=caps.get(cap);entry.workspace=error.workspace;staged.set(error.workspace,{cap,entry});retained=true;}else{error.workspace=undefined;error.conflict=undefined;}}if(type==='view'&&signal?.aborted&&error?.name==='AbortError'){const reason=signal.reason??error;throw isWorkspaceSourceRetirement(reason)?new DOMException(reason.message,'AbortError'):reason;}throw error;
  }finally{if(cap&&!retained)closeCap(cap);}
 }
 async function readBirth(kind,request,{isCurrent,signal,canPublish}={},documentWorkflow=false){
  if(!['create','join'].includes(kind)||typeof isCurrent!=='function')throw TypeError('Actual workspace birth request required.');
  const workspace=workRef.current,generation=loadRef.current,auth=authRef.current,actor=auth?.userId,controller=new AbortController(),current=()=>sessionCurrent(auth,actor)&&(documentWorkflow||workRef.current===workspace&&loadRef.current===generation)&&isCurrent()===true,attempt={controller,isCurrent:current,auth};pendingLoadScopes.add(attempt);
  let cap,retained=false;
  try{
   const combined=signal?AbortSignal.any([signal,controller.signal]):controller.signal,original=await ownerFor({isCurrent:current,signal:combined});
   cap=await (documentWorkflow?original.owner.beginDocumentBirth:original.owner.beginBirth)({kind,request,isCurrent:original.current,signal:combined,canPublish});const entry={owner:original.owner,workspace:null,readScope:isCurrent,documentWorkflow};caps.set(cap,entry);
   const born=await requestWorkspaceAPI(kind==='create'?'/workspaces':'/join',request,{workspacePublication:cap,signal:combined});
   if(!current()||!documentWorkflow&&!isWorkspacePublicationCandidate(born,cap))throw abort();entry.workspace=born;staged.set(born,{cap,entry});retained=true;return born;
  }finally{pendingLoadScopes.delete(attempt);if(cap&&!retained)closeCap(cap);}
 }
 async function readConflictResolution(workspace,conflictId,request,{isCurrent,canPublish,signal,readFollowing}={}){
  const actor=authRef.current?.userId;if(workspace!==workRef.current||!workspaceHasMember(workspace,actor)||workspace.owner!==actor&&workspace.roles?.[actor]==='viewer'||typeof isCurrent!=='function')throw Object.assign(Error('Actual editable conflict resolution source required.'),{name:'UnpreparableInputError'});
  const sourceId=workspace.id,generation=loadRef.current,auth=authRef.current,controller=new AbortController(),current=()=>sessionCurrent(auth,actor)&&isCurrent()===true,presentation=()=>current()&&(typeof canPublish!=='function'||canPublish()===true)&&workRef.current===workspace&&loadRef.current===generation&&workspaceHasMember(workspace,actor)&&!(workspace.owner!==actor&&workspace.roles?.[actor]==='viewer'),attempt={controller,isCurrent:current,auth};pendingLoadScopes.add(attempt);let cap,retained=false;
  try{const combined=signal?AbortSignal.any([signal,controller.signal]):controller.signal,original=await ownerFor({isCurrent:current,signal:combined});cap=await original.owner.beginConflictResolution({workspace,conflictId,request,isCurrent:original.current,canPublish:presentation,signal:combined,readFollowing});const entry={owner:original.owner,workspace:null,readScope:isCurrent,documentWorkflow:true};caps.set(cap,entry);
   const ack=await requestWorkspaceAPI('/workspaces/'+sourceId+'/conflicts/'+conflictId+'/resolve',request,{workspacePublication:cap,signal:combined});if(!original.current())throw abort();entry.workspace=ack.workspace;staged.set(ack.workspace,{cap,entry});retained=true;return ack;
  }catch(error){if(cap&&error?.workspace){const entry=caps.get(cap);if(current()&&(isWorkspacePublicationCandidate(error.workspace,cap)||entry?.owner.nativeTrackCanonicalStatus(error.workspace))){entry.workspace=error.workspace;staged.set(error.workspace,{cap,entry});retained=true;}else error.workspace=undefined;}throw error;
  }finally{pendingLoadScopes.delete(attempt);if(cap&&!retained)closeCap(cap);}
 }
 async function readRecoveryOperation(workspace,request,{isCurrent,canPublish,signal,readFollowing}={}){
  const actor=authRef.current?.userId;if(workspace!==workRef.current||!workspaceHasMember(workspace,actor)||workspace.owner!==actor&&workspace.roles?.[actor]==='viewer'||typeof isCurrent!=='function')throw Object.assign(Error('Actual editable recovery operation source required.'),{name:'UnpreparableInputError'});
  const sourceId=workspace.id,generation=loadRef.current,auth=authRef.current,controller=new AbortController(),current=()=>sessionCurrent(auth,actor)&&isCurrent()===true,presentation=()=>current()&&(typeof canPublish!=='function'||canPublish()===true)&&workRef.current===workspace&&loadRef.current===generation&&workspaceHasMember(workspace,actor)&&!(workspace.owner!==actor&&workspace.roles?.[actor]==='viewer'),attempt={controller,isCurrent:current,auth};pendingLoadScopes.add(attempt);let cap,retained=false;
  try{const combined=signal?AbortSignal.any([signal,controller.signal]):controller.signal,original=await ownerFor({isCurrent:current,signal:combined});cap=await original.owner.beginRecoveryOperation({workspace,request,isCurrent:original.current,canPublish:presentation,signal:combined,readFollowing});const entry={owner:original.owner,workspace:null,readScope:isCurrent,documentWorkflow:true,retainUntilConsumed:true,kind:request.type,actionId:request.id,actor};caps.set(cap,entry);
   const ack=await requestWorkspaceAPI('/workspaces/'+sourceId+'/events',request,{workspacePublication:cap,signal:combined});if(!original.current())throw abort();entry.workspace=ack.workspace;staged.set(ack.workspace,{cap,entry});retained=true;return ack;
  }catch(error){if(cap&&error?.workspace){const entry=caps.get(cap);if(current()&&(isWorkspacePublicationCandidate(error.workspace,cap)||entry?.owner.nativeTrackCanonicalStatus(error.workspace))){entry.workspace=error.workspace;staged.set(error.workspace,{cap,entry});retained=true;}else error.workspace=undefined;}throw error;
  }finally{pendingLoadScopes.delete(attempt);if(cap&&!retained)closeCap(cap);}
 }
 async function readLegacyUndoAction(workspace,request,{isCurrent,canPublish,signal,readFollowing}={}){
  const actor=authRef.current?.userId;if(workspace!==workRef.current||!workspaceHasMember(workspace,actor)||workspace.owner!==actor&&workspace.roles?.[actor]==='viewer'||typeof isCurrent!=='function')throw Object.assign(Error('Actual editable legacy undo source required.'),{name:'UnpreparableInputError'});
  const sourceId=workspace.id,generation=loadRef.current,auth=authRef.current,controller=new AbortController(),current=()=>sessionCurrent(auth,actor)&&isCurrent()===true,presentation=()=>current()&&(typeof canPublish!=='function'||canPublish()===true)&&workRef.current===workspace&&loadRef.current===generation&&workspaceHasMember(workspace,actor)&&!(workspace.owner!==actor&&workspace.roles?.[actor]==='viewer'),attempt={controller,isCurrent:current,auth};pendingLoadScopes.add(attempt);let cap,retained=false;
  try{const combined=signal?AbortSignal.any([signal,controller.signal]):controller.signal,original=await ownerFor({isCurrent:current,signal:combined});cap=await original.owner.beginLegacyUndo({workspace,request,isCurrent:original.current,canPublish:presentation,signal:combined,readFollowing});const entry={owner:original.owner,workspace:null,readScope:isCurrent,documentWorkflow:true};caps.set(cap,entry);
   const ack=await requestWorkspaceAPI('/workspaces/'+sourceId+'/undo',request,{workspacePublication:cap,signal:combined});if(!original.current())throw abort();entry.workspace=ack.workspace;staged.set(ack.workspace,{cap,entry});retained=true;return ack;
  }catch(error){if(cap&&error?.workspace){const entry=caps.get(cap);if(current()&&(isWorkspacePublicationCandidate(error.workspace,cap)||entry?.owner.nativeTrackCanonicalStatus(error.workspace))){entry.workspace=error.workspace;staged.set(error.workspace,{cap,entry});retained=true;}else error.workspace=undefined;}throw error;
  }finally{pendingLoadScopes.delete(attempt);if(cap&&!retained)closeCap(cap);}
 }
 async function readDocumentTrackImport(workspace,request,{isCurrent,signal}={}){
  const actor=authRef.current?.userId;if(workspace!==workRef.current||!workspaceHasMember(workspace,actor)||workspace.owner!==actor&&workspace.roles?.[actor]==='viewer'||typeof isCurrent!=='function')throw Object.assign(Error('Actual editable track-import source required.'),{name:'UnpreparableInputError'});
  const sourceId=workspace.id,revision=workspace.revision,generation=loadRef.current,auth=authRef.current,controller=new AbortController(),current=()=>sessionCurrent(auth,actor)&&isCurrent()===true,presentation=()=>current()&&workRef.current===workspace&&loadRef.current===generation&&workspaceHasMember(workspace,actor)&&!(workspace.owner!==actor&&workspace.roles?.[actor]==='viewer'),attempt={controller,isCurrent:current,auth};pendingLoadScopes.add(attempt);let cap,retained=false;
  try{const combined=signal?AbortSignal.any([signal,controller.signal]):controller.signal,original=await ownerFor({isCurrent:current,signal:combined});cap=await original.owner.beginDocumentTrackImport({sourceId,revision,source:workspace,request,isCurrent:original.current,canPublish:presentation,signal:combined});const entry={owner:original.owner,workspace:null,readScope:isCurrent,documentWorkflow:true};caps.set(cap,entry);
   const ack=await requestWorkspaceAPI('/workspaces/'+sourceId+'/import-tracks',request,{workspacePublication:cap,signal:combined});if(!original.current())throw abort();entry.workspace=ack.workspace;staged.set(ack.workspace,{cap,entry});retained=true;return ack;
  }finally{pendingLoadScopes.delete(attempt);if(cap&&!retained)closeCap(cap);}
 }
 async function readDocumentImport(request,{isCurrent,canPublish,signal,reloadHandoff=false}={}){
  if(typeof isCurrent!=='function'||typeof canPublish!=='function')throw TypeError('Original project import scope required.');
  reloadHandoff=reloadHandoff===true&&typeof request?.workspace?.id==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(request.workspace.id)&&Number.isSafeInteger(request.workspace.revision)&&request.workspace.revision>=0;
  const workspace=workRef.current,generation=loadRef.current,auth=authRef.current,actor=auth?.userId,controller=new AbortController(),current=()=>sessionCurrent(auth,actor)&&isCurrent()===true,presentation=()=>workRef.current===workspace&&loadRef.current===generation&&canPublish()===true,attempt={controller,isCurrent:current,auth};pendingLoadScopes.add(attempt);let cap,retained=false;
  try{const combined=signal?AbortSignal.any([signal,controller.signal]):controller.signal,original=await ownerFor({isCurrent:current,signal:combined});cap=await original.owner.beginDocumentImport({request,isCurrent:original.current,canPublish:presentation,signal:combined,reloadHandoff});const entry={owner:original.owner,workspace:null,readScope:isCurrent,documentWorkflow:true};caps.set(cap,entry);
   const born=await requestWorkspaceAPI('/workspaces/import',request,{workspacePublication:cap,signal:combined});if(!original.current())throw abort();if(reloadHandoff)return born;entry.workspace=born;staged.set(born,{cap,entry});retained=true;return born;
  }finally{pendingLoadScopes.delete(attempt);if(cap&&!retained)closeCap(cap);}
 }
 async function readDocumentCopy(workspace,request,{isCurrent,canPublish,signal}={}){
  if(workspace!==workRef.current||!workspaceHasMember(workspace,authRef.current?.userId)||typeof isCurrent!=='function'||typeof canPublish!=='function')throw Object.assign(Error('Original actual workspace copy source required.'),{name:'UnpreparableInputError'});
  const sourceId=workspace.id,generation=loadRef.current,auth=authRef.current,actor=auth?.userId,controller=new AbortController(),current=()=>sessionCurrent(auth,actor)&&isCurrent()===true,presentation=()=>workRef.current===workspace&&loadRef.current===generation&&canPublish()===true,attempt={controller,isCurrent:current,auth};pendingLoadScopes.add(attempt);let cap,retained=false;
  try{const combined=signal?AbortSignal.any([signal,controller.signal]):controller.signal,original=await ownerFor({isCurrent:current,signal:combined});cap=await original.owner.beginDocumentCopy({sourceId,request,isCurrent:original.current,canPublish:presentation,signal:combined});const entry={owner:original.owner,workspace:null,readScope:isCurrent,documentWorkflow:true};caps.set(cap,entry);
   const born=await requestWorkspaceAPI('/workspaces/'+sourceId+'/copy',request,{workspacePublication:cap,signal:combined});if(!original.current())throw abort();entry.workspace=born;staged.set(born,{cap,entry});retained=true;return born;
  }finally{pendingLoadScopes.delete(attempt);if(cap&&!retained)closeCap(cap);}
 }
 async function readDocumentAction(workspace,request,{isCurrent,signal}={},bootstrapLoad=false){
  const original=await ownerFor({isCurrent,signal});let cap,retained=false;
  try{
   cap=await (bootstrapLoad?original.owner.beginBootstrapLoad:original.owner.beginDocumentAction)({workspace,request,isCurrent:original.current,signal});if(bootstrapLoad){const saved=staged.get(workspace);if(saved)saved.entry.documentWorkflow=true;}const entry={owner:original.owner,workspace:null,readScope:isCurrent,kind:'document-action',documentWorkflow:true};caps.set(cap,entry);
   const ack=await requestWorkspaceAPI('/workspaces/'+workspace.id+'/events',request,{workspacePublication:cap,...(signal?{signal}:{})});if(!original.current())throw abort();const next=await original.owner.prepareWorkspaceActionWorkspace(cap,ack);entry.workspace=next;staged.set(next,{cap,entry});retained=true;return ack;
  }finally{if(cap&&!retained)closeCap(cap);}
 }
 async function readCurrentNativeMetadataAction(workspace,request,options={}){
  const context=currentOwner,auth=authRef.current,actor=auth?.userId,scope=context?.owner&&workspacePublicationScope(context.owner),id=request?.id,revision=request?.revision;
  if(request?.type!=='browse'||!context||context.auth!==auth||!sessionCurrent(auth,actor)||typeof options.isCurrent!=='function'||!hasOwnedCurrentNativeMetadataParent(workspace,scope))throw Object.assign(Error('Actual current native browse prefix required.'),{name:'UnpreparableInputError'});
  const generation=loadRef.current,controller=new AbortController(),current=()=>currentOwner===context&&sessionCurrent(auth,actor)&&workRef.current===workspace&&loadRef.current===generation&&request.type==='browse'&&request.id===id&&request.revision===revision&&request.compact===true&&options.isCurrent()===true,attempt={controller,isCurrent:current,auth};pendingLoadScopes.add(attempt);let cap,retained=false;
  try{
   const signal=options.signal?AbortSignal.any([options.signal,controller.signal]):controller.signal;
   // Call synchronously: the original owner captures the genuine physical
   // parent before its first metadata wait; ownerFor/bootstrap is not involved.
   const pending=context.owner.beginCurrentNativeMetadataAction({workspace,request,isCurrent:current,signal});cap=await pending;if(!current())throw abort();
   const entry={owner:context.owner,workspace:null,kind:'browse',actionId:id,actor};caps.set(cap,entry);
   const ack=await requestWorkspaceAPI('/workspaces/'+workspace.id+'/events',request,{workspacePublication:cap,signal});if(!current())throw abort();
   const nativeRevision=own(ack,'revision')?.value;
   // A preceding committed VIEW may have lost its obsolete HTTP observer.
   // Preserve this exact validated ACK for the original transport's native
   // gap GET; never reconstruct skipped events or repeat the browse POST.
   if(Number.isSafeInteger(nativeRevision)&&nativeRevision>workspace.revision+1){context.owner.retainGapResponse(cap,ack);entry.gapAck=true;retained=true;return ack;}
   const next=await context.owner.prepareMetadataActionWorkspace(cap,ack);if(!current())throw abort();entry.workspace=next;staged.set(next,{cap,entry});retained=true;return Object.freeze({...ack,workspace:next});
  }finally{pendingLoadScopes.delete(attempt);if(cap&&!retained){if(caps.has(cap))closeCap(cap);else context.owner.finishRead(cap);}}
 }
 async function readCurrentWorkspaceAction(workspace,request,options={}){
  if(workspace!==workRef.current||typeof options.isCurrent!=='function')throw Object.assign(Error('Actual current workspace action required.'),{name:'UnpreparableInputError'});
  const generation=loadRef.current,auth=authRef.current,actor=auth?.userId,controller=new AbortController(),current=()=>sessionCurrent(auth,actor)&&workRef.current===workspace&&loadRef.current===generation&&workspaceHasMember(workspace,actor)&&!(workspace.owner!==actor&&workspace.roles?.[actor]==='viewer')&&options.isCurrent()===true,attempt={controller,isCurrent:current,auth};pendingLoadScopes.add(attempt);let cap,retained=false;
  try{const signal=options.signal?AbortSignal.any([options.signal,controller.signal]):controller.signal,original=await ownerFor({isCurrent:current,signal});cap=await original.owner.beginCurrentWorkspaceAction({workspace,request,isCurrent:original.current,signal,readFollowing:options.readFollowing,retainUntilConsumed:options.retainUntilConsumed});const entry={owner:original.owner,workspace:null,kind:request.type,actionId:request.id,actor,retainUntilConsumed:options.retainUntilConsumed===true};caps.set(cap,entry);
   const ack=await requestWorkspaceAPI('/workspaces/'+workspace.id+'/events',request,{workspacePublication:cap,signal});if(!current())throw abort();const next=await original.owner.prepareWorkspaceActionWorkspace(cap,ack);entry.workspace=next;staged.set(next,{cap,entry});retained=true;return ack;
  }catch(error){if(cap&&error?.workspace){if(current()&&isWorkspacePublicationCandidate(error.workspace,cap)){const entry=caps.get(cap);entry.workspace=error.workspace;staged.set(error.workspace,{cap,entry});retained=true;}else{error.workspace=undefined;error.conflict=undefined;}}throw error;
  }finally{pendingLoadScopes.delete(attempt);if(cap&&!retained)closeCap(cap);}
 }
 async function readCurrentLoadAction(workspace,request,options={}){
  if(typeof options.isCurrent!=='function')throw TypeError('Actual native LOAD scope required.');if(workspace!==workRef.current)throw Object.assign(Error('Native LOAD requires its actual current workspace identity.'),{name:'UnpreparableInputError'});const generation=loadRef.current,auth=authRef.current,actor=auth?.userId,controller=new AbortController(),current=()=>sessionCurrent(auth,actor)&&workRef.current===workspace&&loadRef.current===generation&&workspaceHasMember(workspace,actor)&&!(workspace.owner!==actor&&workspace.roles?.[actor]==='viewer')&&options.isCurrent()===true,attempt={controller,isCurrent:current,auth};pendingLoadScopes.add(attempt);
  try{return await readTypedAction(workspace,request,{...options,isCurrent:current,signal:options.signal?AbortSignal.any([options.signal,controller.signal]):controller.signal},'load');}finally{pendingLoadScopes.delete(attempt);}
 }
 function reconcilePendingActions(){for(const attempt of pendingLoadScopes){let current=false;try{current=attempt.isCurrent()===true;}catch{}if(!current)attempt.controller.abort();}for(const [cap,entry]of caps)if(entry.kind&&!(holdsJournalResponse(entry)&&entry.workspace)){let current=false;try{current=entry.owner.hasPendingAction(cap)===true;}catch{}if(!current)closeCap(cap);}}
 async function readRetainedUndo(workspace,request,{isCurrent,signal,readFollowing,retainUntilConsumed=false}={},currentRequest=false){
  const original=await ownerFor({isCurrent,signal});let cap,retained=false;
  try{cap=await (currentRequest?original.owner.beginCurrentRetainedUndoAction:original.owner.beginRetainedUndoAction)({workspace,request,isCurrent:original.current,signal,readFollowing,retainUntilConsumed});const entry={owner:original.owner,workspace:null,kind:'retained-undo',actionId:request.id,actor:authRef.current.userId,retainUntilConsumed:retainUntilConsumed===true};caps.set(cap,entry);
   const ack=await requestWorkspaceAPI('/workspaces/'+workspace.id+'/undo',request,{workspacePublication:cap,...(signal?{signal}:{})});if(!original.current())throw abort();const next=await original.owner.prepareWorkspaceActionWorkspace(cap,ack);if(!original.current())throw abort();entry.workspace=next;staged.set(next,{cap,entry});retained=true;return Object.freeze({...ack,workspace:next});
  }catch(error){if(cap&&error?.workspace){if(original.current()&&isWorkspacePublicationCandidate(error.workspace,cap)){const entry=caps.get(cap);entry.workspace=error.workspace;staged.set(error.workspace,{cap,entry});retained=true;}else{error.workspace=undefined;error.conflict=undefined;}}throw error;
  }finally{if(cap&&!retained)closeCap(cap);}
 }
 async function readRetainedUndoAction(workspace,request,options={}){
  if(api.readSupport(workspace))return readRetainedUndo(workspace,request,options);
  if(workspace!==workRef.current||typeof options.isCurrent!=='function')throw Object.assign(Error('Actual current retained undo workspace required.'),{name:'UnpreparableInputError'});
  const generation=loadRef.current,auth=authRef.current,actor=auth?.userId,controller=new AbortController(),current=()=>sessionCurrent(auth,actor)&&workRef.current===workspace&&loadRef.current===generation&&workspaceHasMember(workspace,actor)&&!(workspace.owner!==actor&&workspace.roles?.[actor]==='viewer')&&options.isCurrent()===true,attempt={controller,isCurrent:current,auth};pendingLoadScopes.add(attempt);
  try{return await readRetainedUndo(workspace,request,{...options,isCurrent:current,signal:options.signal?AbortSignal.any([options.signal,controller.signal]):controller.signal},true);}finally{pendingLoadScopes.delete(attempt);}
 }
 async function readCommittedEvent(workspace,notice,{isCurrent,signal,readFollowing}={},nextEvent=false){
  const original=await ownerFor({isCurrent,signal});let cap,retained=false;
  try{cap=await (nextEvent?original.owner.beginNextEventAction:original.owner.beginEventAction)({workspace,eventId:notice?.eventId,type:notice?.eventType,revision:notice?.revision,isCurrent:original.current,signal,readFollowing});const entry={owner:original.owner,workspace:null,kind:'committed-event-read',actor:authRef.current.userId};caps.set(cap,entry);
   const ack=await requestWorkspaceAPI(nextEvent?ownedNextEventReadPath(workspace.id,workspace.revision):ownedEventReadPath(workspace.id,notice.eventId,workspace.revision),undefined,{workspacePublication:cap,...(signal?{signal}:{})});if(!original.current())throw abort();const next=await original.owner.prepareEventActionWorkspace(cap,ack);if(!original.current())throw abort();entry.workspace=next;staged.set(next,{cap,entry});retained=true;return Object.freeze({...ack,workspace:next});
  }finally{if(cap&&!retained)closeCap(cap);}
 }
 const api=Object.freeze({
  captureAuthContinuity(workspace){const owner=currentOwner;if(!owner||!sessionCurrent(owner.auth,owner.auth.userId)||workRef.current!==workspace)return null;return owner.owner.captureAuthContinuity(workspace);},
  bindGovernor(governor){
   if(!governor)throw TypeError('Actual aggregate governor required.');
   if(binding)retire();if(!alive){alive=true;gate=deferred();epoch={};}
   const captured={governor};binding=captured;gate.resolve(captured);
   return ()=>{if(binding===captured)retire();};
  },
  retire,retireSession,reconcilePendingActions,beginRead,finishRead:closeCap,whenForegroundIdle,async beginEventNoticeControl(options){const original=await ownerFor(options);return original.owner.beginEventNoticeControl({...options,isCurrent:original.current});},subscribePublication(listener){if(typeof listener!=='function')throw TypeError('Publication observer required.');publications.add(listener);return()=>publications.delete(listener);},readEventAction:(workspace,notice,options)=>readCommittedEvent(workspace,notice,options),readNextEventAction:(workspace,options)=>readCommittedEvent(workspace,null,options,true),
  readRecoveryOperation,readConflictResolution,readLegacyUndoAction,releaseDocumentResponse(workspace){const saved=staged.get(workspace);if(saved?.entry.documentWorkflow)closeCap(saved.cap);},readBootstrapLoad:(workspace,request,options)=>readDocumentAction(workspace,request,options,true),readDocumentTrackImport,readDocumentImport,readDocumentCopy,readDocumentAction,captureDocumentFunding(){const auth=authRef.current,actor=auth?.userId;return()=>sessionCurrent(auth,actor);},readDocumentBirth:(request,options)=>readBirth('create',request,options,true),
  readBirth,readRetainedUndoAction,hasPendingSourceAction,hasPendingViewAction:(id,actor)=>hasPendingSourceAction(id,actor,'view'),
  finishSourceAction,finishViewAction:finishSourceAction,
  readCurrentNativeMetadataAction,readCurrentNativeMetadataSupport(workspace,type){const context=currentOwner;if(type!=='browse'||!context||!sessionCurrent(context.auth,context.auth.userId))return null;const scope=workspacePublicationScope(context.owner);return hasOwnedCurrentNativeMetadataParent(workspace,scope)?Object.freeze({scope}):null;},
  readCurrentWorkspaceAction,readMetadataAction:(workspace,request,options)=>readTypedAction(workspace,request,options,request.type),
  readWorkspaceAction:(workspace,request,options)=>request.type==='load'?readCurrentLoadAction(workspace,request,options):readTypedAction(workspace,request,options,request.type),
  readViewAction:(workspace,request,options)=>readTypedAction(workspace,request,options,'view'),
  readOverlayAction:(workspace,request,options)=>readTypedAction(workspace,request,options,'overlay'),
  readAnnotationMutationAction:(workspace,request,options)=>readTypedAction(workspace,request,options,request.type),
  readRemoveAnnotationAction:(workspace,request,options)=>readTypedAction(workspace,request,options,'removeAnnotation'),
  readFreeformAction:(workspace,request,options)=>readTypedAction(workspace,request,options,request.type),
  readAnnotationAction:(workspace,request,options)=>readTypedAction(workspace,request,options,'annotation'),
  readSelectionAction:(workspace,request,options)=>readTypedAction(workspace,request,options,'selection'),
  async read(path,{isCurrent,readFollowing,fromRevision}={}){
   if(typeof isCurrent!=='function')throw TypeError('Actual authenticated read scope required.');
   const match=/^\/workspaces\/([A-Za-z0-9_-]{1,128})$/.exec(path);if(!match)throw TypeError('Exact saved workspace detail path required.');
   let cap,retained=false;
   try{
    const request=createSavedWorkspaceRequest({preparePublication:async signal=>{cap=await beginRead({workspaceId:match[1],isCurrent,signal,readFollowing,fromRevision});return cap;}});
    const workspace=await request(path),entry=caps.get(cap);
    if(!entry||isCurrent()!==true||!isWorkspacePublicationCandidate(workspace,cap))throw abort();
    entry.workspace=workspace;entry.readScope=isCurrent;staged.set(workspace,{cap,entry});retained=true;return workspace;
   }finally{if(cap&&!retained)closeCap(cap);}
  },
  hasCandidate(workspace){const saved=staged.get(workspace);return !!saved&&isWorkspacePublicationCandidate(workspace,saved.cap);},
  discardReads(readScope){for(const {cap,entry} of [...staged.values()])if(entry.readScope===readScope)closeCap(cap);},
  nativeTrackCanonicalStatus(workspace){return currentOwner?.owner.nativeTrackCanonicalStatus(workspace)??null;},
  prepareCanonicalAccept(workspace,options){const context=currentOwner,owner=context?.owner,token=owner?.prepareCanonicalAccept(workspace);if(!token)return null;const saved=staged.get(workspace);let contextChanged=false,contextPreserved=false,prior=workRef.current,continuity=options?.authContinuity;options=null;return Object.freeze({get presentationContextChanged(){return contextChanged&&currentOwner===context&&sessionCurrent(context.auth,context.auth.userId);},get presentationContextPreserved(){return contextPreserved&&currentOwner===context&&sessionCurrent(context.auth,context.auth.userId);},commit(){try{contextChanged=false;contextPreserved=false;const accepted=token.commit();if(accepted){contextPreserved=preservesOwnedAuthContinuity(continuity,prior,presentationAuth?.deref(),context.auth.userId,workspace.id);contextChanged=acceptPresentationContext(context);}return accepted;}finally{prior=null;continuity=null;if(saved&&!holdsJournalResponse(saved.entry))closeCap(saved.cap);}}});},
  prepareAccept(workspace,options){
   const context=currentOwner,owner=context?.owner,token=owner?.prepareAccept(workspace);if(!token)return null;
   const saved=staged.get(workspace);
   let contextChanged=false,contextPreserved=false,prior=workRef.current,continuity=options?.authContinuity;options=null;
   return Object.freeze({following:token.following??null,get presentationContextChanged(){return contextChanged&&currentOwner===context&&sessionCurrent(context.auth,context.auth.userId);},get presentationContextPreserved(){return contextPreserved&&currentOwner===context&&sessionCurrent(context.auth,context.auth.userId);},commit(){let accepted=false;try{contextChanged=false;contextPreserved=false;accepted=token.commit();if(accepted){contextPreserved=preservesOwnedAuthContinuity(continuity,prior,presentationAuth?.deref(),context.auth.userId,workspace.id);contextChanged=acceptPresentationContext(context);}return accepted;}finally{prior=null;continuity=null;try{if(saved&&!holdsJournalResponse(saved.entry))closeCap(saved.cap);}finally{if(accepted)for(const listener of [...publications])try{listener();}catch{}}}}});
  },
  forgetCurrent(workspace){for(const {cap,entry} of [...staged.values()])if(!holdsJournalResponse(entry))closeCap(cap);currentOwner?.owner.forgetCurrent(workspace);},
  readSupport(workspace){const owner=currentOwner?.owner;if(!owner)return null;const scope=workspacePublicationScope(owner),descriptor=readOwnedWorkspacePublication(workspace,scope);return descriptor?Object.freeze({scope,descriptor}):null;},
  readNavigationSupport(workspace){const owner=currentOwner?.owner;if(!owner)return null;const scope=workspacePublicationScope(owner),descriptor=readOwnedWorkspaceNavigationSource(workspace,scope)??readOwnedCurrentNavigationBodySource(workspace,scope);return descriptor?Object.freeze({scope,descriptor}):null;},
  // Inspection scope only; each selected origin must still prove its exact row,
  // prefix or private field entry through its dedicated admitted constructor.
  readRunInspectionSupport(workspace){const owner=currentOwner?.owner;if(!owner)return null;const scope=workspacePublicationScope(owner),native=readOwnedWorkspaceHistorySource(workspace,scope);if(native)return Object.freeze({scope,origin:'native-history',descriptor:native});const privateSource=readOwnedPrivateWorkspaceHistorySource(workspace,scope)??readOwnedCurrentNavigationBodySource(workspace,scope);return privateSource?Object.freeze({scope,origin:privateSource.origin,descriptor:privateSource}):null;},
 });
 return api;
}
