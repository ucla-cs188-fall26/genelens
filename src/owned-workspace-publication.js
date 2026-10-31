import {workspaceSourceReservation,workspaceNativeRunMemberBound} from '../shared/workspace-source-reservation.js';
export {workspaceSourceReservation};
import {runConstructionFrame,runConstructionField,finishRunConstructionFrame,typedRunConstructionBounds,refineRunConstructionCounts} from './run-construction-bounds.js';
import {validateUndoIntent,sameUndoRequest} from '../shared/retained-undo.js';
import {ownedWorkspaceActionProtocol,ownedWorkspaceEventProtocol} from '../shared/owned-workspace-action-protocol.js';
import {prepareOwnedEventNoticeControl} from './owned-event-notice-control.js';
import {createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {workspaceHasMember} from '../shared/workspace-membership.js';
import {applyAction,applyOwnedWorkspaceMetadataAction} from '../shared/model.js';
import {assertTranscriptCoercionEnvironment} from '../shared/transcript-catalogue-work.js';
import {ownedEventReadPath,ownedNextEventReadPath} from '../shared/owned-event-read-path.js';
import {yieldNativeWorkspaceTask} from '../shared/native-workspace-task.js';
const header='x-biolens-workspace-shape',parse=JSON.parse,freeze=Object.freeze,create=Object.create,own=Object.getOwnPropertyDescriptor,ownKeys=Reflect.ownKeys,arrayIsArray=Array.isArray;
const weakSetHas=WeakSet.prototype.has,weakSetAdd=WeakSet.prototype.add;
const apply=Reflect.apply,bodyOf=own(Response.prototype,'body').get,getReader=ReadableStream.prototype.getReader,read=ReadableStreamDefaultReader.prototype.read,cancel=ReadableStreamDefaultReader.prototype.cancel,cancelStream=ReadableStream.prototype.cancel,unlock=ReadableStreamDefaultReader.prototype.releaseLock;
const originalRunPurposeRecords=new WeakMap();
const retainedUndoAction=action=>['retained-undo-post','native-current-retained-undo-post'].includes(action?.nativeOrigin);
const eventReadAction=action=>action?.nativeOrigin==='committed-event-get'||action?.nativeOrigin==='committed-next-event-get';
const contexts=new WeakMap(),sources=new WeakMap(),owners=new WeakMap(),scopeOwners=new WeakMap();
const authContinuities=new WeakMap();
// Prepaid once in each original native backing, before decode/construction.
// Fixed 16 virtual aliases cover the weak entry/witness fields, lease/release
// closure, owner slot, and temporary preparation/check aliases. Not heap proof.
const authContinuityControl=estimateEvidenceEnvelope({intentUnits:0,aliasCount:16});
// Private presentation continuity only: never a native/source certificate.
export function preservesOwnedAuthContinuity(lease,workspace,previousAuth,actorId,workspaceId){
 const held=authContinuities.get(lease),record=held?.record;
 return !!held&&held.auth===previousAuth&&held.actorId===actorId&&record.live&&record.references>0&&record.workspace===workspace&&workspace?.id===workspaceId&&workspaceHasMember(workspace,actorId);
}
const documentHandoffs=new WeakSet();
export function isWorkspaceDocumentHandoffRequired(error){return !!error&&typeof error==='object'&&documentHandoffs.has(error);}
function documentHandoffRequired(workspaceId){const error=Object.assign(Error('This workspace requires a separate document to open within the current capacity.'),{name:'WorkspaceDocumentHandoffRequired',workspaceId});return error;}
const publicationRetirements=new WeakSet();
const abort=()=>{const error=new DOMException('Workspace source publication retired.','AbortError');apply(weakSetAdd,publicationRetirements,[error]);return error;};
export function isWorkspaceSourceRetirement(error){return apply(weakSetHas,publicationRetirements,[error]);}
const unavailable=()=>Object.assign(Error('Owned workspace publication is unavailable.'),{name:'UnpreparableInputError'});
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Workspace source accounting exceeds safe integer capacity.'),{name:'ResourceLimitError'});return value;};
const sum=(...terms)=>integer(terms.reduce((total,value)=>total+integer(value),0));
const finish=ticket=>{if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();};
function finishTransport(context){if(context.transportFinished)return;context.transportFinished=true;context.nativeTicket.release();context.nativeTicket.finish();if(context.closed)contexts.delete(context.cap);}
function wait(value,signal,cancel=abort){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(cancel());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(cancel());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(cancel()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
function shapeOf(response,shapeHeader=header){
 const text=response.headers.get(shapeHeader);
 // Proxy/server failures are not native workspace publications. Report their
 // HTTP status without decoding or adopting an unqualified error body; the
 // original transport finally still confirms body cleanup before refund.
 if(text===null&&!response.ok)throw Object.assign(Error(`Workspace request failed (HTTP ${response.status}).`),{status:response.status});
 if(typeof text!=='string'||text.length>1024)throw unavailable();
 const value=parse(text),keys=['bytes','objects','arrays','scalars','stringUnits','totalOwnKeys','totalOwnKeyUnits','maxOwnStringKeys','maxOwnKeyUnits','maxDepth'];
 if(!value||ownKeys(value).length!==keys.length)throw unavailable();
 for(const key of keys)integer(value[key]);if(value.bytes<1||value.maxDepth<1)throw unavailable();return freeze(value);
}

function retireRecord(record){if(record.retired)return;record.retired=true;record.retirement.abort();}
function retireOtherRunPurposes(owner,workspaceId){for(const purpose of owner.runPurposes)if(purpose.workspaceId!==workspaceId||purpose.currentBody&&purpose.currentBody!==owner.current||purpose.transcriptLineage&&purpose.transcriptLineage!==owner.current?.transcriptLineage)purpose.stop();}
function releaseBacking(backing){while(backing&&!--backing.references){const previous=backing.previous,pin=backing.pin;backing.root=null;backing.previous=null;backing.pin=null;pin.release();backing=previous;}}
const metadataAction=type=>['browse','bookmark','removeBookmark','rename','analysis','research'].includes(type);
const branchFields=freeze(['name','browseLocation','versionBookmarks','analyses','researchRuns','view','selection','pinned','annotations','overlays','freeformAnnotations','deletedAnnotations']);
function releaseBranch(branch){if(branch&&!--branch.references){const pin=branch.pin;branch.root=null;branch.pin=null;pin.release();}}
function releaseMetadataBackings(value){for(const row of value?.bookmarks??[])releaseBranch(row);releaseBacking(value?.analyses);releaseBacking(value?.researchRuns);}
function releaseRawCache(cache){if(!cache||--cache.references)return;const pin=cache.pin;cache.bytes=null;cache.pin=null;pin.release();}
function evictRawCache(record){const cache=record.cache;record.rawBytes=null;record.cache=null;releaseRawCache(cache);}
function evictCachesForCapacity(ticket,owner){const state=ticket.snapshot();if(state.status!=='waiting'||!['local-capacity','aggregate-capacity'].includes(state.waitingFor))return;for(const record of owner.records??[])if(record.cache)evictRawCache(record);if(ticket.snapshot().status==='waiting')for(const control of owner.noticeControls??[])control.retire('capacity');}
function recordCurrent(record){
 if(!record.committed||record.retired||record.sourceQualified===false)return false;
 const owner=record.owner;
 let current=false;try{current=!!record.live&&owner.current===record&&owner.authCurrent()&&owner.workRef.current===record.workspace&&owner.loadRef.current===record.generation&&workspaceHasMember(record.workspace,owner.actorId)&&owner.ledger.owns(owner.scope)&&owner.authCurrent()&&owner.workRef.current===record.workspace&&owner.loadRef.current===record.generation&&record.live&&!record.retired;}catch{}
 if(!current)retireRecord(record);return current;
}
function privateWorkingRecordCurrent(record){
 if(!record?.committed||record.retired||record.sourceQualified!==false)return false;
 const owner=record.owner;let current=false;try{current=!!record.live&&owner.current===record&&owner.authCurrent()&&owner.workRef.current===record.workspace&&owner.loadRef.current===record.generation&&workspaceHasMember(record.workspace,owner.actorId)&&owner.ledger.owns(owner.scope)&&owner.authCurrent()&&owner.workRef.current===record.workspace&&owner.loadRef.current===record.generation;}catch{}
 if(!current)retireRecord(record);return current;
}
// A failed/completed navigation may leave the last accepted immutable body as
// the owner's actual current client prefix at a newer UI generation. Reading
// that physically held body privately does not renew its native certificate.
function privateCurrentNavigationBody(record){
 if(!record?.committed||!record.live||!record.workspace||record.navigationDataRevoked)return false;
 const owner=record.owner;let authorized=false;
 try{authorized=owner.authCurrent()&&owner.ledger.owns(owner.scope);}catch{}
 if(!authorized){record.navigationDataRevoked=true;return false;}
 try{return owner.current===record&&owner.workRef.current===record.workspace&&workspaceHasMember(record.workspace,owner.actorId)&&Number.isSafeInteger(owner.loadRef.current)&&owner.loadRef.current>=0&&owner.authCurrent()&&owner.ledger.owns(owner.scope);}catch{return false;}
}
// A NEW compact native ACK may extend this exact still-held native prefix.
// This predicate never revives the old pointer's READ/source certificate.
export function hasOwnedCurrentNativeMetadataParent(workspace,scope){
 const record=workspace&&typeof workspace==='object'?sources.get(workspace):null;
 return !!record&&record.owner.scope===scope&&record.sourceQualified!==false&&privateCurrentNavigationBody(record);
}
function typedActionParentCurrent(action){
 if(action?.nativeOrigin!=='current-native-metadata-post')return !!action?.parent&&recordCurrent(action.parent);
 return action.parent.sourceQualified!==false&&action.parentPurpose?.isCurrent()===true&&privateCurrentNavigationBody(action.parent)&&action.parent.owner.loadRef.current===action.generation;
}
// A durable document lineage owns funded native responses, never current UI
// source authority. Presentation qualification remains independent.
function documentRecordCurrent(record){return !!record?.live&&!record.retired&&!record.committed&&['create','bootstrap'].includes(record.context?.documentWorkflow?.kind)&&!record.context.closed&&record.context.current();}
/** Actor/session physical source ledger. Workspace/load/READ are independently
 * captured at actual accept; work-bound R/A ledgers are never weakened/reused. */
export function createWorkspacePublicationOwner({actorId,sessionToken,authRef,statusRef,workRef,loadRef,governor,policy,priority,retainTransportBytes=false,schedule=yieldNativeWorkspaceTask,workQuantum=2048}={}){
 if(!['foreground','evidence'].includes(priority)||!policy||!governor||typeof actorId!=='string'||!actorId||!sessionToken)throw TypeError('Explicit actor publication governor/policy required.');
 if(typeof schedule!=='function'||!Number.isSafeInteger(workQuantum)||workQuantum<1||workQuantum>2048)throw TypeError('Bounded workspace publication scheduler required.');
 for(const ref of [authRef,statusRef,workRef,loadRef])if(!ref||!own(ref,'current')||!Object.hasOwn(own(ref,'current'),'value'))throw TypeError('Actual publication refs required.');
 const auth=authRef.current;let alive=true;
 const authCurrent=()=>alive&&authRef.current===auth&&auth?.phase==='verified'&&auth.userId===actorId&&statusRef.current?.userId===actorId;
 if(!authCurrent())throw unavailable();
 const ledger=createGovernedEvidenceResourceLedger({actorId,sessionToken,isCurrent:authCurrent,governor,capacity:policy.capacity,foregroundReserve:policy.foregroundReserve,...(policy.structureReserve?{structureReserve:policy.structureReserve}:{})});
 const scope=freeze({ledger,actorId,sessionToken}),pending=new Set(),records=new Set();
 const state={actorId,authRef,statusRef,workRef,loadRef,authCurrent,scope,ledger,governor,priority,retainTransportBytes:retainTransportBytes===true,schedule,workQuantum,current:null,noticeControls:new Set(),runPurposes:new Set()};
 scopeOwners.set(scope,state);
 let authContinuityLease=null;
 function drop(record){
  if(--record.references)return;retireRecord(record);record.live=false;sources.delete(record.workspace);records.delete(record);
  const annotationBacking=record.annotationBacking,freeformBackings=record.freeformBackings,backing=record.backing,pin=record.pin,branches=record.branchBackings,metadataBackings=record.metadataBackings,wrapper=record.wrapperPin,metadata=record.metadata,following=record.followingPin,cache=record.cache;
  // Clear owning body/cache/membership aliases BEFORE their final backing debit.
  // Shared branches keep their own existing reference and funded root until zero.
  record.workspace=null;record.data=null;record.rawBytes=null;record.backing=null;record.annotationBacking=null;record.freeformBackings=null;record.branchBackings=null;record.metadataBackings=null;record.wrapperPin=null;record.pin=null;record.context=null;record.following=null;record.followingPin=null;record.metadata=null;record.cache=null;record.nativeTracks=null;record.nativeRuns=null;record.nativeRunManifests=null;record.nativeBodyRetained=null;
  releaseBacking(annotationBacking);for(const row of freeformBackings??[])releaseBranch(row);if(backing)releaseBacking(backing);else pin.release();for(const field of branchFields)releaseBranch(branches?.[field]);releaseMetadataBackings(metadataBackings);wrapper?.release();metadata.release();following?.release();releaseRawCache(cache);
 }

 function captureAuthContinuity(workspace){
  const record=sources.get(workspace);
  if(authContinuityLease||!record||record.owner!==state||!(recordCurrent(record)||privateWorkingRecordCurrent(record)))return null;
  // Exactly one continuity lease per owner uses the explicit fixed control
  // envelope prepaid in the retained original native backing. Compact children
  // keep that backing alive; no payload copy or source permission is acquired.
  record.references++;let released=false;
  const lease=freeze({release(){if(released)return;released=true;authContinuities.delete(lease);if(authContinuityLease===lease)authContinuityLease=null;drop(record);}});
  // The private membership/witness is covered by that prepaid 16-alias slot.
  authContinuities.set(lease,{record,auth,actorId});authContinuityLease=lease;return lease;
 }
 async function beginRead({workspaceId,isCurrent,signal,retainIdenticalCurrent=false,readFollowing,fromRevision,nativeBirth,workspaceChoice=false}={}){
  if((!nativeBirth&&(typeof workspaceId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(workspaceId)))||typeof isCurrent!=='function')throw TypeError('Captured actual workspace read required.');
  if(readFollowing!==undefined&&typeof readFollowing!=='function'||fromRevision!==undefined&&(!Number.isSafeInteger(fromRevision)||fromRevision<0))throw TypeError('Actual bounded following scope required.');
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native workspace read signal required.');
  const controller=new AbortController(),stop=()=>controller.abort();signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();
  const current=()=>!controller.signal.aborted&&authCurrent()&&isCurrent()===true&&authCurrent()&&!controller.signal.aborted;
  const ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority,reservation:{...estimateEvidenceEnvelope({intentUnits:0,aliasCount:4}).reservation,readers:1}});let metadata,handedOut=false;
  evictCachesForCapacity(ticket,state);
  try{
   await wait(ticket.ready,controller.signal);if(!current())throw abort();metadata=ticket.retainPhysical({token:freeze({}),cost:estimateEvidenceEnvelope({intentUnits:0,aliasCount:4}).retainedCost});
   const context={owner:state,workspaceId,nativeBirth,workspaceChoice:workspaceChoice===true,nativeLegacyUndo:null,nativeConflictResolution:null,nativeRecoveryOperation:null,retainUntilConsumed:false,gapOpaque:false,current,controller,metadata,nativeTicket:ticket,transportStarted:false,transportFinished:false,record:null,reusedRecord:null,retainIdenticalCurrent:retainIdenticalCurrent===true,readFollowing,fromRevision,closed:false,signal,stop};
   const cap=freeze({});context.cap=cap;contexts.set(cap,context);pending.add(context);
   handedOut=true;return cap;
  }catch(error){metadata?.release();signal?.removeEventListener('abort',stop);throw error;}finally{if(!handedOut)finish(ticket);}
 }
 async function beginBirth({kind,request,isCurrent,signal,documentWorkflow=false,canPublish}={}){
  if(!['create','join'].includes(kind)||!request||typeof request!=='object'||typeof isCurrent!=='function')throw unavailable();
  const workspace=workRef.current,generation=loadRef.current,presentation=()=>workRef.current===workspace&&loadRef.current===generation&&(documentWorkflow?canPublish()===true:isCurrent()===true)&&workRef.current===workspace&&loadRef.current===generation;
  if(documentWorkflow&&(kind!=='create'||typeof canPublish!=='function'))throw unavailable();
  const cap=await beginRead({isCurrent:documentWorkflow?isCurrent:presentation,signal,nativeBirth:{kind,request,path:kind==='create'?'/workspaces':'/join'}});const context=contexts.get(cap);context.publishCurrent=presentation;context.documentWorkflow=documentWorkflow?freeze({kind,current:context.current}):null;return cap;
 }
 async function beginRecoveryOperation({workspace,request,isCurrent,canPublish,signal,readFollowing}={}){
  if(workspace!==workRef.current||!workspaceHasMember(workspace,actorId)||workspace.owner!==actorId&&workspace.roles?.[actorId]==='viewer'||!['edit','annotation','updateAnnotation','removeAnnotation','restoreAnnotation','freeformAnnotation','removeFreeformAnnotation','rename'].includes(request?.type)||typeof request.id!=='string'||request.compact!==undefined||typeof isCurrent!=='function'||typeof canPublish!=='function')throw unavailable();
  const cap=await beginRead({workspaceId:workspace.id,isCurrent,signal,readFollowing,fromRevision:workspace.revision}),context=contexts.get(cap);context.retainUntilConsumed=true;context.nativeRecoveryOperation={source:workspace,owner:own(workspace,'owner')?.value,members:own(workspace,'members')?.value,roles:own(workspace,'roles')?.value};context.publishCurrent=canPublish;context.action={request,id:request.id,type:request.type,nativeOrigin:'native-current-action-post',baselineRevision:workspace.revision,fullWorkspace:true};return cap;
 }
 async function beginConflictResolution({workspace,conflictId,request,isCurrent,canPublish,signal,readFollowing}={}){
  if(workspace!==workRef.current||!workspaceHasMember(workspace,actorId)||workspace.owner!==actorId&&workspace.roles?.[actorId]==='viewer'||typeof conflictId!=='string'||!conflictId||!request||!Number.isSafeInteger(request.revision)||request.revision<0||request.revision>workspace.revision||!['keep-current','apply-reviewed'].includes(request.resolution)||typeof isCurrent!=='function'||typeof canPublish!=='function')throw unavailable();
  const cap=await beginRead({workspaceId:workspace.id,isCurrent,signal,readFollowing,fromRevision:workspace.revision}),context=contexts.get(cap);context.nativeConflictResolution={request,conflictId,source:workspace,owner:own(workspace,'owner')?.value,members:own(workspace,'members')?.value,roles:own(workspace,'roles')?.value,path:'/workspaces/'+workspace.id+'/conflicts/'+conflictId+'/resolve'};context.publishCurrent=canPublish;return cap;
 }
 async function beginLegacyUndo({workspace,request,isCurrent,canPublish,signal,readFollowing}={}){
  if(workspace!==workRef.current||!workspaceHasMember(workspace,actorId)||workspace.owner!==actorId&&workspace.roles?.[actorId]==='viewer'||!request||ownKeys(request).length!==1||!Object.hasOwn(own(request,'redo')??{},'value')||typeof isCurrent!=='function'||typeof canPublish!=='function')throw unavailable();
  const cap=await beginRead({workspaceId:workspace.id,isCurrent,signal,readFollowing,fromRevision:workspace.revision}),context=contexts.get(cap);context.nativeLegacyUndo={request,source:workspace,owner:own(workspace,'owner')?.value,members:own(workspace,'members')?.value,roles:own(workspace,'roles')?.value,path:'/workspaces/'+workspace.id+'/undo'};context.publishCurrent=canPublish;return cap;
 }
 async function beginDocumentTrackImport({sourceId,revision,source,request,isCurrent,canPublish,signal}={}){
  if(typeof sourceId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(sourceId)||!Number.isSafeInteger(revision)||revision<0||!request||request.revision!==revision||typeof isCurrent!=='function'||typeof canPublish!=='function')throw unavailable();
  const cap=await beginRead({workspaceId:sourceId,isCurrent,signal}),context=contexts.get(cap);context.nativeTrackImport={request,revision,source,owner:own(source,'owner')?.value,members:own(source,'members')?.value,roles:own(source,'roles')?.value,path:'/workspaces/'+sourceId+'/import-tracks'};context.publishCurrent=canPublish;context.documentWorkflow=freeze({kind:'tracks',current:context.current});return cap;
 }
 async function beginDocumentImport({request,isCurrent,canPublish,signal,reloadHandoff=false}={}){
  if(!request||typeof request!=='object'||typeof isCurrent!=='function'||typeof canPublish!=='function')throw unavailable();
  const sourceId=own(request.workspace??{},'id')?.value,sourceRevision=own(request.workspace??{},'revision')?.value;
  const workspace=workRef.current,generation=loadRef.current,cap=await beginRead({isCurrent,signal,nativeBirth:{kind:'import',request,path:'/workspaces/import',...(reloadHandoff?{reloadHandoff:true,requestId:crypto.randomUUID(),sourceId,sourceRevision}: {})}}),context=contexts.get(cap);
  context.publishCurrent=()=>workRef.current===workspace&&loadRef.current===generation&&canPublish()===true&&workRef.current===workspace&&loadRef.current===generation;context.documentWorkflow=freeze({kind:'import',current:context.current});return cap;
 }
 async function beginDocumentCopy({sourceId,request,isCurrent,canPublish,signal}={}){
  if(typeof sourceId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(sourceId)||!request||typeof request!=='object'||typeof isCurrent!=='function'||typeof canPublish!=='function')throw unavailable();
  const workspace=workRef.current,generation=loadRef.current,cap=await beginRead({isCurrent,signal,nativeBirth:{kind:'copy',sourceId,request,path:'/workspaces/'+sourceId+'/copy'}}),context=contexts.get(cap);
  context.publishCurrent=()=>workRef.current===workspace&&loadRef.current===generation&&canPublish()===true&&workRef.current===workspace&&loadRef.current===generation;context.documentWorkflow=freeze({kind:'copy',current:context.current});return cap;
 }
 async function beginBootstrapLoad({workspace,request,isCurrent,signal}={}){
  const parent=sources.get(workspace),context=parent?.context,birth=context?.nativeBirth?.kind,nativeRead=context&&!context.action&&!context.nativeBirth&&!context.nativeTrackImport&&!context.nativeLegacyUndo&&!context.nativeConflictResolution;
  if(!parent||parent.owner!==state||parent.committed||!parent.live||parent.retired||!context||context.closed||!context.current()||context.publishCurrent?.()===false||!(nativeRead||birth==='create'||birth==='join')||workspace.owner!==actorId||!workspace.state||!!workspace.state.sequence||!arrayIsArray(workspace.events)||workspace.events.length!==0||request?.type!=='load'||request.payload?.demonstration!==true)throw unavailable();
  context.documentWorkflow=freeze({kind:'bootstrap',current:context.current});context.publishCurrent??=context.current;
  return beginDocumentAction({workspace,request,isCurrent,signal},true);
 }
 async function beginDocumentAction({workspace,request,isCurrent,signal}={},bootstrapLoad=false){
  const parent=sources.get(workspace);if(!parent||parent.owner!==state||!documentRecordCurrent(parent)||!['load','view','analysis'].includes(request?.type)||request.compact!==undefined||request.revision!==workspace.revision||typeof request.id!=='string'||!request.id||typeof isCurrent!=='function')throw unavailable();
  if(parent.context.documentWorkflow.kind==='bootstrap'&&!(bootstrapLoad?request.type==='load'&&request.payload?.demonstration===true:request.type==='view'&&parent.context.action?.type==='load'))throw unavailable();
  const lineage=parent.context.documentWorkflow,current=()=>lineage.current()&&isCurrent()===true&&lineage.current(),cap=await beginRead({workspaceId:workspace.id,isCurrent:current,signal,fromRevision:workspace.revision}),context=contexts.get(cap);
  if(!current()){api.finishRead(cap);throw abort();}parent.references++;context.documentWorkflow=parent.context.documentWorkflow;context.publishCurrent=parent.context.publishCurrent;context.action={parent,request,id:request.id,type:request.type,nativeOrigin:'durable-document-post',baselineRevision:workspace.revision,parentHeld:true,fullWorkspace:true};return cap;
 }
 async function beginTypedAction({workspace,request,isCurrent,signal,readFollowing}={},type){
  const parent=sources.get(workspace);if(!parent||parent.owner!==state||!recordCurrent(parent)||request?.type!==type||type==='selection'&&!!request.payload?.kind&&!['interval','boundary','interval-set'].includes(request.payload.kind)||request.compact!==true||typeof request.id!=='string'||typeof isCurrent!=='function')throw unavailable();
  const current=()=>recordCurrent(parent)&&isCurrent()===true&&recordCurrent(parent);
  const cap=await beginRead({workspaceId:workspace.id,isCurrent:current,signal,readFollowing,fromRevision:workspace.revision}),context=contexts.get(cap);if(!current()){api.finishRead(cap);throw abort();}
  parent.references++;context.action={parent,request,id:request.id,type,parentHeld:true,fullWorkspace:ownedWorkspaceActionProtocol(type)?.mode==='workspace'};context.parentSignal=parent.retirement.signal;context.parentRetire=()=>{if(!context.gapOpaque&&context.record?.committed!==true)context.controller.abort(type==='view'?abort():undefined);};context.parentSignal.addEventListener('abort',context.parentRetire,{once:true});if(context.parentSignal.aborted)context.parentRetire();return cap;
 }
 async function beginLoadAction({workspace,request,isCurrent,signal,readFollowing}={}){
  const generation=loadRef.current,revision=workspace?.revision;if(workspace!==workRef.current||!workspaceHasMember(workspace,actorId)||workspace.owner!==actorId&&workspace.roles?.[actorId]==='viewer'||request?.type!=='load'||request.compact!==true||typeof request.id!=='string'||!Number.isSafeInteger(revision)||revision<0||typeof isCurrent!=='function')throw unavailable();
  const current=()=>workRef.current===workspace&&loadRef.current===generation&&workspaceHasMember(workspace,actorId)&&!(workspace.owner!==actorId&&workspace.roles?.[actorId]==='viewer')&&isCurrent()===true&&workRef.current===workspace&&loadRef.current===generation;
  const cap=await beginRead({workspaceId:workspace.id,isCurrent:current,signal,readFollowing,fromRevision:revision}),context=contexts.get(cap);if(!current()){api.finishRead(cap);throw abort();}context.action={request,id:request.id,type:'load',nativeOrigin:'native-load-post',baselineRevision:revision,fullWorkspace:true};return cap;
 }
 async function beginCurrentNativeMetadataAction({workspace,request,isCurrent,signal}={}){
  const parent=sources.get(workspace),generation=loadRef.current,type='browse',id=request?.id,revision=request?.revision;
  if(!parent||parent.owner!==state||parent.sourceQualified===false||!privateCurrentNavigationBody(parent)||workspace.owner!==actorId&&workspace.roles?.[actorId]==='viewer'||request?.type!==type||request.compact!==true||revision!==workspace.revision||typeof id!=='string'||!id||typeof isCurrent!=='function')throw unavailable();
  // acquireOriginalRunPurpose increments the actual native body ref before its
  // first metadata await. No controller/bootstrap wait may precede this loan.
  let purpose=await acquireOriginalRunPurpose(parent,{signal},false,null,true,null,true),cap,transferred=false;
  const current=()=>!!purpose&&purpose.isCurrent()&&privateCurrentNavigationBody(parent)&&loadRef.current===generation&&request.type===type&&request.id===id&&request.revision===revision&&request.compact===true&&isCurrent()===true;
  try{
   if(!current())throw abort();cap=await beginRead({workspaceId:workspace.id,isCurrent:current,signal,fromRevision:revision});const context=contexts.get(cap);if(!current())throw abort();
   context.action={parent,parentPurpose:purpose,request,id,type,nativeOrigin:'current-native-metadata-post',generation,baselineRevision:revision,fullWorkspace:false};transferred=true;
   const held=context.action.parentPurpose;context.parentSignal=held.retirementSignal;context.parentRetire=()=>{if(context.record?.committed!==true)context.controller.abort();};context.parentSignal.addEventListener('abort',context.parentRetire,{once:true});if(context.parentSignal.aborted)context.parentRetire();return cap;
  }catch(error){if(cap)api.finishRead(cap);throw error;}finally{if(!transferred)purpose?.release();}
 }
 async function beginCurrentWorkspaceAction({workspace,request,isCurrent,signal,readFollowing,retainUntilConsumed=false}={}){
  const protocol=ownedWorkspaceActionProtocol(request?.type),generation=loadRef.current,revision=workspace?.revision;
  if(!protocol||!(protocol.fallback==='current-full'||protocol.origin==='current-request'&&request.type!=='load')||workspace!==workRef.current||!workspaceHasMember(workspace,actorId)||workspace.owner!==actorId&&workspace.roles?.[actorId]==='viewer'||typeof request.id!=='string'||!Number.isSafeInteger(revision)||revision<0||typeof isCurrent!=='function')throw unavailable();
  const current=()=>workRef.current===workspace&&loadRef.current===generation&&workspaceHasMember(workspace,actorId)&&!(workspace.owner!==actorId&&workspace.roles?.[actorId]==='viewer')&&isCurrent()===true&&workRef.current===workspace&&loadRef.current===generation;
  const cap=await beginRead({workspaceId:workspace.id,isCurrent:current,signal,readFollowing,fromRevision:revision}),context=contexts.get(cap);if(!current()){api.finishRead(cap);throw abort();}context.retainUntilConsumed=retainUntilConsumed===true;context.action={request,id:request.id,type:request.type,nativeOrigin:'native-current-action-post',baselineRevision:revision,fullWorkspace:true};return cap;
 }
 async function beginCurrentRetainedUndoAction({workspace,request,isCurrent,signal,readFollowing,retainUntilConsumed=false}={}){
  validateUndoIntent(request);const generation=loadRef.current,revision=workspace?.revision;
  if(workspace!==workRef.current||!workspaceHasMember(workspace,actorId)||workspace.owner!==actorId&&workspace.roles?.[actorId]==='viewer'||!Number.isSafeInteger(revision)||revision<0||typeof isCurrent!=='function')throw unavailable();
  const current=()=>workRef.current===workspace&&loadRef.current===generation&&workspaceHasMember(workspace,actorId)&&!(workspace.owner!==actorId&&workspace.roles?.[actorId]==='viewer')&&isCurrent()===true&&workRef.current===workspace&&loadRef.current===generation;
  const cap=await beginRead({workspaceId:workspace.id,isCurrent:current,signal,readFollowing,fromRevision:revision}),context=contexts.get(cap);if(!current()){api.finishRead(cap);throw abort();}context.retainUntilConsumed=retainUntilConsumed===true;context.action={request,id:request.id,type:'retained-undo',path:'/workspaces/'+workspace.id+'/undo',nativeOrigin:'native-current-retained-undo-post',baselineRevision:revision,fullWorkspace:true};return cap;
 }
 async function beginRetainedUndoAction({workspace,request,isCurrent,signal,readFollowing,retainUntilConsumed=false}={}){
  validateUndoIntent(request);const parent=sources.get(workspace);if(!parent||parent.owner!==state||!recordCurrent(parent)||typeof isCurrent!=='function')throw unavailable();
  const current=()=>recordCurrent(parent)&&isCurrent()===true&&recordCurrent(parent),cap=await beginRead({workspaceId:workspace.id,isCurrent:current,signal,readFollowing,fromRevision:workspace.revision}),context=contexts.get(cap);if(!current()){api.finishRead(cap);throw abort();}
  parent.references++;context.retainUntilConsumed=retainUntilConsumed===true;context.action={parent,request,id:request.id,type:'retained-undo',path:'/workspaces/'+workspace.id+'/undo',nativeOrigin:'retained-undo-post',parentHeld:true,fullWorkspace:true};context.parentSignal=parent.retirement.signal;context.parentRetire=()=>{if(context.record?.committed!==true)context.controller.abort();};context.parentSignal.addEventListener('abort',context.parentRetire,{once:true});if(context.parentSignal.aborted)context.parentRetire();return cap;
 }
 async function beginEventAction({workspace,eventId,type,revision,isCurrent,signal,readFollowing}={}){
  const parent=sources.get(workspace);if(!parent||parent.owner!==state||!recordCurrent(parent)||!ownedWorkspaceEventProtocol(type)||revision!==workspace.revision+1||typeof eventId!=='string'||!eventId||eventId.length>80||!Number.isSafeInteger(workspace.revision)||workspace.revision<0||workspace.revision>=Number.MAX_SAFE_INTEGER||typeof isCurrent!=='function')throw unavailable();
  const current=()=>recordCurrent(parent)&&isCurrent()===true&&recordCurrent(parent),cap=await beginRead({workspaceId:workspace.id,isCurrent:current,signal,readFollowing,fromRevision:workspace.revision}),context=contexts.get(cap);if(!current()){api.finishRead(cap);throw abort();}
  const path=ownedEventReadPath(workspace.id,eventId,workspace.revision);parent.references++;context.action={parent,id:eventId,type,path,nativeOrigin:'committed-event-get',parentHeld:true};context.parentSignal=parent.retirement.signal;context.parentRetire=()=>{if(context.record?.committed!==true)context.controller.abort();};context.parentSignal.addEventListener('abort',context.parentRetire,{once:true});if(context.parentSignal.aborted)context.parentRetire();return cap;
 }
 async function beginNextEventAction({workspace,isCurrent,signal,readFollowing}={}){
  const parent=sources.get(workspace);if(!parent||parent.owner!==state||!recordCurrent(parent)||!Number.isSafeInteger(workspace.revision)||workspace.revision<0||workspace.revision>=Number.MAX_SAFE_INTEGER||typeof isCurrent!=='function')throw unavailable();
  const current=()=>recordCurrent(parent)&&isCurrent()===true&&recordCurrent(parent),cap=await beginRead({workspaceId:workspace.id,isCurrent:current,signal,readFollowing,fromRevision:workspace.revision}),context=contexts.get(cap);if(!current()){api.finishRead(cap);throw abort();}
  const path=ownedNextEventReadPath(workspace.id,workspace.revision);parent.references++;context.action={parent,id:null,type:null,path,nativeOrigin:'committed-next-event-get',parentHeld:true};context.parentSignal=parent.retirement.signal;context.parentRetire=()=>{if(context.record?.committed!==true)context.controller.abort();};context.parentSignal.addEventListener('abort',context.parentRetire,{once:true});if(context.parentSignal.aborted)context.parentRetire();return cap;
 }
 async function beginEventNoticeControl({workspaceId,isCurrent,signal}={}){if(typeof isCurrent!=='function')throw TypeError('Captured socket lifetime required.');let control;control=await prepareOwnedEventNoticeControl({scope,workspaceId,isCurrent:()=>authCurrent()&&isCurrent()===true,signal,onFinish:()=>state.noticeControls.delete(control)});if(!control.isCurrent()){control.retire();throw abort();}state.noticeControls.add(control);return control;}
 function retainGapResponse(cap,data){
  const context=contexts.get(cap),action=context?.action,event=data&&own(data,'event')?.value,revision=data&&own(data,'revision')?.value;
  if(!context||context.owner!==state||context.closed||context.ack?.data!==data||!action?.parent||action.fullWorkspace||!context.current()||!typedActionParentCurrent(action)||own(event??{},'id')?.value!==action.id||own(event??{},'type')?.value!==action.type||own(event??{},'userId')?.value!==actorId||!Number.isSafeInteger(revision)||own(event,'revision')?.value!==revision||revision<=action.parent.workspace.revision+1)throw unavailable();
  context.gapOpaque=true;
 }
 function handoffGapResponse(cap){
  const context=contexts.get(cap),record=state.current;if(!context||context.owner!==state||context.closed||!context.gapOpaque||!context.ack||!authCurrent()||!record?.live||!record.committed||record.workspace?.id!==context.workspaceId||workRef.current?.id!==context.workspaceId)return false;
  // Opaque original ACK aliases remain funded under the actual canonical owner.
  // Its workspace graph/certificate is untouched; only the GET supplies source.
  record.backing={pin:context.ack.pin,previous:record.backing,references:1};context.ack=null;return true;
 }
 function nativeTrackCanonicalStatus(workspace){
  const record=sources.get(workspace),context=record?.context,track=context?.nativeTrackImport??context?.nativeLegacyUndo??context?.nativeConflictResolution??context?.nativeRecoveryOperation,current=workRef.current;
  if(!record||record.owner!==state||record.committed||!track||context.closed||!context.current()||!workspaceHasMember(workspace,actorId))return null;
  if(!current||current.id!==workspace.id||current.revision>workspace.revision)return 'newer-current';
  if(current!==track.source&&current.revision===workspace.revision)return 'newer-current';
  if(current!==track.source&&(own(current,'owner')?.value!==track.owner||own(current,'members')?.value!==track.members||own(current,'roles')?.value!==track.roles))return 'metadata-conflict';
  return 'ready';
 }
// Opt-in journal scopes retain the original response reference through consumption.
 // Commit acquires a separate canonical reference; finishRead releases the response.
 const api=freeze({captureAuthContinuity,beginRecoveryOperation,beginConflictResolution,beginLegacyUndo,retainGapResponse,handoffGapResponse,beginCurrentWorkspaceAction,beginCurrentNativeMetadataAction,beginMetadataAction:options=>{if(!metadataAction(options?.request?.type))throw unavailable();return beginTypedAction(options,options.request.type);},prepareMetadataActionWorkspace:(cap,data)=>prepareWorkspaceTypedAction(cap,data,contexts.get(cap)?.action?.type),beginCurrentRetainedUndoAction,beginBootstrapLoad,beginDocumentTrackImport,beginDocumentImport,beginDocumentCopy,beginDocumentAction,beginBirth,beginDocumentBirth:options=>beginBirth({...options,kind:'create',documentWorkflow:true}),beginLoadAction,beginRetainedUndoAction,beginRead,beginEventNoticeControl,beginEventAction,beginNextEventAction,prepareEventActionWorkspace:(cap,data)=>{if(!eventReadAction(contexts.get(cap)?.action))throw unavailable();return prepareCommittedEventAction(cap,data);},beginWorkspaceAction:options=>{if(ownedWorkspaceActionProtocol(options?.request?.type)?.mode!=='workspace')throw unavailable();return beginTypedAction(options,options.request.type);},prepareWorkspaceActionWorkspace:async(cap,data)=>{const context=contexts.get(cap);if(!context||context.owner!==state||context.closed||!context.action?.fullWorkspace||context.record?.data!==data||!context.current())throw unavailable();return context.record.workspace;},beginViewAction:options=>beginTypedAction(options,'view'),beginSelectionAction:options=>beginTypedAction(options,'selection'),beginAnnotationAction:options=>beginTypedAction(options,'annotation'),beginOverlayAction:options=>beginTypedAction(options,'overlay'),beginRemoveAnnotationAction:options=>beginTypedAction(options,'removeAnnotation'),beginAnnotationMutationAction:options=>{if(!['updateAnnotation','restoreAnnotation'].includes(options?.request?.type))throw unavailable();return beginTypedAction(options,options.request.type);},beginFreeformAction:options=>{if(!['freeformAnnotation','removeFreeformAnnotation'].includes(options?.request?.type))throw unavailable();return beginTypedAction(options,options.request.type);},hasPendingAction(cap){const context=contexts.get(cap);return !!context&&context.owner===state&&!context.closed&&!!context.action&&(context.gapOpaque?authCurrent()&&!context.controller.signal.aborted:context.current());},prepareViewActionWorkspace:(cap,data)=>prepareWorkspaceTypedAction(cap,data,'view'),prepareSelectionActionWorkspace:(cap,data)=>prepareWorkspaceTypedAction(cap,data,'selection'),prepareAnnotationActionWorkspace:(cap,data)=>prepareWorkspaceTypedAction(cap,data,'annotation'),prepareOverlayActionWorkspace:(cap,data)=>prepareWorkspaceTypedAction(cap,data,'overlay'),prepareRemoveAnnotationActionWorkspace:(cap,data)=>prepareWorkspaceTypedAction(cap,data,'removeAnnotation'),prepareAnnotationMutationWorkspace:(cap,data)=>prepareWorkspaceTypedAction(cap,data,contexts.get(cap)?.action?.type),prepareFreeformActionWorkspace:(cap,data)=>prepareWorkspaceTypedAction(cap,data,contexts.get(cap)?.action?.type),finishRead(cap){const context=contexts.get(cap);if(!context||context.owner!==state||context.closed)return;context.closed=true;pending.delete(context);context.signal?.removeEventListener('abort',context.stop);context.parentSignal?.removeEventListener('abort',context.parentRetire);if(!context.transportFinished||context.action)context.controller.abort();context.nativeTicket.release();if(!context.transportStarted)finishTransport(context);if(context.record){if(!context.record.committed||context.retainUntilConsumed)drop(context.record);}else context.metadata.release();context.ack?.pin.release();context.ack=null;if(context.action?.parentPurpose){const purpose=context.action.parentPurpose;context.action.parentPurpose=null;purpose.release();}if(context.action?.parentHeld){context.action.parentHeld=false;drop(context.action.parent);}if(context.reusedRecord){drop(context.reusedRecord);context.reusedRecord=null;}if(context.transportFinished)contexts.delete(cap);},nativeTrackCanonicalStatus,prepareCanonicalAccept(workspace){
  if(nativeTrackCanonicalStatus(workspace)!=='ready')return null;const record=sources.get(workspace),context=record.context,generation=loadRef.current;let used=false;
  return freeze({commit(){if(used)return false;used=true;if(!record.live||record.committed||context.closed||context.controller.signal.aborted||sources.get(workspace)!==record||!authCurrent()||workRef.current!==workspace||loadRef.current!==generation||!workspaceHasMember(workspace,actorId))return false;
   const old=state.current;record.generation=generation;if(context.retainUntilConsumed)record.references++;record.committed=true;record.sourceQualified=false;record.context=null;state.current=record;retireOtherRunPurposes(state,workspace.id);if(old&&old!==record){retireRecord(old);drop(old);}return true;
  }});
 },prepareAccept(workspace){
  const record=sources.get(workspace);if(!record||record.owner!==state||record.committed||!record.context.current()||record.context.publishCurrent?.()===false||!workspaceHasMember(workspace,actorId))return null;
  const previous=workRef.current,generation=loadRef.current+(previous?.id===workspace.id?0:1),context=record.context;let used=false;
  return freeze({following:record.following??null,commit(){if(used)return false;used=true;if(!record.live||record.committed||context.closed||context.controller.signal.aborted||sources.get(workspace)!==record||!authCurrent()||workRef.current!==workspace||loadRef.current!==generation||!workspaceHasMember(workspace,actorId))return false;
   const old=state.current;record.generation=generation;if(context.retainUntilConsumed)record.references++;record.committed=true;record.context=null;state.current=record;retireOtherRunPurposes(state,workspace.id);if(old&&old!==record){retireRecord(old);drop(old);}return recordCurrent(record);
  }});
 },forgetCurrent(workspace){retireOtherRunPurposes(state,workRef.current?.id);const old=state.current;if(old?.workspace===workspace&&recordCurrent(old))return;state.current=null;retireOtherRunPurposes(state,workRef.current?.id);if(old){retireRecord(old);drop(old);}},retire(){if(!alive)return;alive=false;state.governor=null;for(const purpose of state.runPurposes)purpose.stop();for(const context of pending)context.controller.abort();if(state.current){const old=state.current;state.current=null;retireRecord(old);drop(old);}ledger.dispose();},diagnostics:()=>ledger.diagnostics()});
 owners.set(api,state);state.drop=drop;state.records=records;return api;
}
export function workspacePublicationSignal(cap){const context=contexts.get(cap);if(!context||context.closed)throw unavailable();return context.controller.signal;}
export function workspacePublicationActionType(cap){const context=contexts.get(cap);return context&&!context.closed?context.action?.type??null:null;}
export function workspacePublicationCurrentFullTransport(cap){return contexts.get(cap)?.action?.nativeOrigin==='native-current-action-post';}
export function workspacePublicationConflictResolutionTransport(cap){return !!contexts.get(cap)?.nativeConflictResolution;}
export function workspacePublicationLegacyUndoTransport(cap){return !!contexts.get(cap)?.nativeLegacyUndo;}
export function workspacePublicationTracksTransport(cap){return !!contexts.get(cap)?.nativeTrackImport;}
export function workspacePublicationImportHandoffRequest(cap){const context=contexts.get(cap);return context?.nativeBirth?.reloadHandoff===true?context.nativeBirth.requestId:null;}
export function workspacePublicationImportTransport(cap){return contexts.get(cap)?.nativeBirth?.kind==='import';}
export function workspacePublicationCopyTransport(cap){return contexts.get(cap)?.nativeBirth?.kind==='copy';}
export function workspacePublicationDocumentTransport(cap){return contexts.get(cap)?.action?.nativeOrigin==='durable-document-post';}
export function workspacePublicationBirthTransport(cap){const context=contexts.get(cap);return !!context&&!context.closed&&!!context.nativeBirth&&!['copy','import'].includes(context.nativeBirth.kind);}
export function workspacePublicationActionTransport(cap){const context=contexts.get(cap);return !!context&&!context.closed&&!!context.action&&context.action.nativeOrigin!=='durable-document-post';}
export function beginWorkspacePublicationTransport(cap,{url,body}={}){const context=contexts.get(cap);if(!context||context.closed||context.transportStarted||!context.current())throw unavailable();if(context.nativeConflictResolution?(url!==context.nativeConflictResolution.path||body!==context.nativeConflictResolution.request):context.nativeLegacyUndo?(url!==context.nativeLegacyUndo.path||body!==context.nativeLegacyUndo.request):context.nativeTrackImport?(url!==context.nativeTrackImport.path||body!==context.nativeTrackImport.request):context.nativeBirth?(url!==context.nativeBirth.path||body!==context.nativeBirth.request):context.action?(eventReadAction(context.action)?(url!==context.action.path||body!==undefined):(url!==(retainedUndoAction(context.action)?context.action.path:'/workspaces/'+context.workspaceId+'/events')||body!==context.action.request)):(url!=='/workspaces/'+context.workspaceId||body!==undefined))throw TypeError(context.action?'Owned action publication requires its exact original action POST.':'Owned source publication requires its exact original workspace GET.');context.transportStarted=true;}
export function finishWorkspacePublicationFetchFailure(cap){const context=contexts.get(cap);if(context?.transportStarted)finishTransport(context);}

const actionFields=['versionBookmarks','bookmarkId','analyses','researchRuns','browseLocation','view','payload','pinnedCards','record','position','key','theme','layout','dockHeight','samples','time','center','span','rotation','camera','target','sceneLevel','strand','geneView','reducedMotion','sequence2d','panel','dockOpen','selection','tracks','events','updatedAt','sourceContext','inspectionOnly','domain','sourceVersion','start','end','name','kind','intervals','focusOwner','segments','length','id','offset','referenceStart','boundary','affinity','assembly','contig','annotations','deletedAnnotations','freeformAnnotations','overlays','enabled','anchor','label','color','points','plane','style','presentation','provenance','author','hidden','mappingStatus','status','updatedBy','restoreStatus','sourceAnchor','normal','origin','quaternion','worldPoint','engine','collection','version','motifId','thresholdPolicy','profileVersion','profileSource','score','pValue','adjustedPValue','strandScores','significance','statisticalScope','profileTests','outputCapAffectsStatistics','correction','distribution','qValues','background','sequenceHash','sequenceLength','revision','A','C','G','T'];
const actionMethods=[[String.prototype,['trim',Symbol.iterator]],[Object.getPrototypeOf(''[Symbol.iterator]()),['next']],[Object.getPrototypeOf([][Symbol.iterator]()),['next']],[Object,['entries','fromEntries','keys','values','isFrozen']],[JSON,['stringify']],[RegExp.prototype,['test']],[Set.prototype,['add','has','size']],[Map.prototype,['get','set','has','values',Symbol.iterator]],[Object.getPrototypeOf(new Map().values()),['next']],[Object.getPrototypeOf(Object.getPrototypeOf(new Map().values())),[Symbol.iterator]],[Math,['min','max']],[Array.prototype,['filter','every','map','some','sort','flatMap','push','includes','at','find','findIndex','reduce']],[globalThis,['structuredClone','Set','Map','RegExp']],...[Object.prototype,Array.prototype,String.prototype,Number.prototype,Boolean.prototype].map(proto=>[proto,actionFields])].flatMap(([object,keys])=>keys.map(key=>({object,key,before:own(object,key)})));
function actionEnvironment(){assertTranscriptCoercionEnvironment();for(let index=0;index<actionMethods.length;index++){const {object,key,before}=actionMethods[index],after=own(object,key);if(!after&&!before)continue;if(!after||!before||after.value!==before.value||after.get!==before.get||after.set!==before.set||after.writable!==before.writable||after.enumerable!==before.enumerable||after.configurable!==before.configurable)throw unavailable();}}
function arrayKeyUnits(count){let result=6,start=0,end=10,width=1;while(start<count){const finish=Math.min(count,end);result=sum(result,integer((finish-start)*width));start=finish;end=integer(end*10);width++;}return result;}
function viewActionShape(parent,ack,eventCount,headers){const twice=key=>integer(2*ack[key]),keyUnits=keys=>keys.reduce((total,key)=>sum(total,key.length),0);return freeze({bytes:sum(parent.bytes,twice('bytes'),128),objects:sum(parent.objects,twice('objects'),8),arrays:sum(parent.arrays,twice('arrays'),8),scalars:sum(parent.scalars,twice('scalars'),8),stringUnits:sum(parent.stringUnits,twice('stringUnits'),64),totalOwnKeys:sum(parent.totalOwnKeys,twice('totalOwnKeys'),32),totalOwnKeyUnits:sum(parent.totalOwnKeyUnits,twice('totalOwnKeyUnits'),128),maxOwnStringKeys:Math.max(parent.maxOwnStringKeys,ack.maxOwnStringKeys,eventCount+1,...headers.map(keys=>keys.length)),maxOwnKeyUnits:Math.max(parent.maxOwnKeyUnits,ack.maxOwnKeyUnits,arrayKeyUnits(eventCount),...headers.map(keyUnits)),maxDepth:Math.max(parent.maxDepth,sum(ack.maxDepth,4))});}
function overlayActionShape(base,keys,units){return freeze({...base,bytes:sum(base.bytes,integer(64*keys),integer(2*units),2048),objects:sum(base.objects,4),arrays:sum(base.arrays,2),scalars:sum(base.scalars,keys),stringUnits:sum(base.stringUnits,units,256),totalOwnKeys:sum(base.totalOwnKeys,keys,16),totalOwnKeyUnits:sum(base.totalOwnKeyUnits,units,256),maxOwnStringKeys:Math.max(base.maxOwnStringKeys,keys),maxOwnKeyUnits:Math.max(base.maxOwnKeyUnits,units)});}
function freeformActionShape(parent,ack,N,headers,count){const base=viewActionShape(parent,ack,N,headers);return freeze({...base,bytes:sum(base.bytes,integer(2*ack.bytes),16384),objects:sum(base.objects,ack.objects,8),arrays:sum(base.arrays,ack.arrays,4),scalars:sum(base.scalars,ack.scalars,32),stringUnits:sum(base.stringUnits,ack.stringUnits,4096),totalOwnKeys:sum(base.totalOwnKeys,ack.totalOwnKeys,count,64),totalOwnKeyUnits:sum(base.totalOwnKeyUnits,ack.totalOwnKeyUnits,arrayKeyUnits(count),4096),maxOwnStringKeys:Math.max(base.maxOwnStringKeys,count+1,32),maxOwnKeyUnits:Math.max(base.maxOwnKeyUnits,arrayKeyUnits(count),1024),maxDepth:base.maxDepth});}
function anchoredActionShape(base,parent,M,focusUnits,segmentCount,copiedObjects,copiedKeys,copiedKeyUnits,maxSegmentKeys,maxSegmentKeyUnits){
 const extra=integer(M*8192),scaled=key=>integer(M*parent[key]);
 return freeze({bytes:sum(base.bytes,scaled('bytes'),extra,integer(2*focusUnits),integer(64*copiedKeys),integer(2*copiedKeyUnits)),objects:sum(base.objects,scaled('objects'),copiedObjects),arrays:sum(base.arrays,scaled('arrays'),copiedObjects),scalars:sum(base.scalars,scaled('scalars'),copiedKeys),stringUnits:sum(base.stringUnits,scaled('stringUnits'),extra,focusUnits,copiedKeyUnits),totalOwnKeys:sum(base.totalOwnKeys,scaled('totalOwnKeys'),copiedKeys),totalOwnKeyUnits:sum(base.totalOwnKeyUnits,scaled('totalOwnKeyUnits'),copiedKeyUnits,extra),maxOwnStringKeys:Math.max(base.maxOwnStringKeys,segmentCount+1,M+1,maxSegmentKeys,32),maxOwnKeyUnits:Math.max(base.maxOwnKeyUnits,arrayKeyUnits(segmentCount),arrayKeyUnits(M),maxSegmentKeyUnits,1024),maxDepth:Math.max(base.maxDepth,sum(parent.maxDepth,8))});
}
async function prepareCommittedEventAction(cap,data){
 const context=contexts.get(cap),action=context?.action;if(!eventReadAction(action))throw unavailable();if(context.closed||!context.current())throw abort();if(context.action.fullWorkspace&&context.record?.data===data)return context.record.workspace;if(context.ack?.data!==data)throw unavailable();
 if(action.nativeOrigin==='committed-next-event-get'){const event=own(data,'event')?.value;if(!event)throw unavailable();const type=own(event,'type')?.value,id=own(event,'id')?.value;if(typeof id!=='string'||!id||id.length>80)throw unavailable();if(!ownedWorkspaceEventProtocol(type))throw Object.assign(unavailable(),{unsupportedSourceEvent:true});action.type=type;action.id=id;}
 return prepareWorkspaceTypedAction(cap,data,action.type);
}
async function prepareExistingTypedAction(context,parent,ack,event,revision){
 const owner=context.owner,check=()=>{actionEnvironment();if(context.closed||context.ack!==ack||!context.current()||!recordCurrent(parent))throw abort();};check();let original,steps=0,ticket;
 for(const row of parent.workspace.events){check();if(row?.id===event.id&&row.revision===revision){original=row;break;}if(++steps>=owner.workQuantum){steps=0;await wait(owner.schedule(freeze({phase:'native-idempotent-prefix'})),context.controller.signal);check();}}
 if(!original)throw unavailable();const K=sum(parent.shape.totalOwnKeys,ack.shape.totalOwnKeys,16),U=sum(parent.shape.totalOwnKeyUnits,ack.shape.totalOwnKeyUnits),F=sum(parent.shape.maxDepth,ack.shape.maxDepth,4);
 try{ticket=owner.scope.ledger.request({key:owner.scope.ledger.allocateResourceKey(),subscriber:{},priority:owner.priority,reservation:{readers:0,transientBytes:sum(integer(128*K),integer(2*U),integer(128*F),2048),retainedBytes:0,rowSlots:sum(integer(4*K),integer(4*F),32),keySlots:sum(integer(2*K),16)}});evictCachesForCapacity(ticket,owner);await wait(ticket.ready,context.controller.signal);check();
  const frames=[{left:original,right:event}];while(frames.length){check();const pair=frames.pop();if(pair.left===pair.right)continue;if(!pair.left||!pair.right||typeof pair.left!=='object'||typeof pair.right!=='object'||arrayIsArray(pair.left)!==arrayIsArray(pair.right))throw unavailable();const keys=ownKeys(pair.left);if(keys.length!==ownKeys(pair.right).length)throw unavailable();for(const key of keys){const other=own(pair.right,key);if(!other||!Object.hasOwn(other,'value'))throw unavailable();const left=own(pair.left,key).value,right=other.value;if(left!==right){if(left&&right&&typeof left==='object'&&typeof right==='object')frames.push({left,right});else throw unavailable();}if(++steps>=owner.workQuantum){steps=0;await wait(owner.schedule(freeze({phase:'native-idempotent-compare'})),context.controller.signal);check();}}}
  // The duplicate native ACK remains a real funded response borrow; its event
  // aliases can outlive this action under the unchanged canonical source owner.
  parent.backing={pin:ack.pin,previous:parent.backing,references:1};context.ack=null;parent.references++;context.reusedRecord=parent;return parent.workspace;
 }finally{finish(ticket);}
}
async function prepareWorkspaceTypedAction(cap,data,type){
 const context=contexts.get(cap),action=context?.action,ack=context?.ack,owner=context?.owner,parent=action?.parent;
 if(!context||context.closed||!action||action.type!==type||!ownedWorkspaceActionProtocol(type)||ack?.data!==data||!context.current()||!typedActionParentCurrent(action))throw unavailable();
 actionEnvironment();
 const event=own(data,'event')?.value,revision=own(data,'revision')?.value;
 if(!event||own(event,'id')?.value!==action.id||own(event,'type')?.value!==type||!eventReadAction(action)&&type==='selection'&&own(event,'payload')?.value?.kind!==action.request.payload?.kind||(eventReadAction(action)?typeof own(event,'userId')?.value!=='string':own(event,'userId')?.value!==owner.actorId)||!Number.isSafeInteger(revision)||own(event,'revision')?.value!==revision)throw unavailable();
 if(action.nativeOrigin==='current-native-metadata-post'&&revision!==parent.workspace.revision+1)throw unavailable();if(revision<=parent.workspace.revision)return prepareExistingTypedAction(context,parent,ack,event,revision);if(revision!==parent.workspace.revision+1)throw unavailable();
 const scope=owner.scope,controller=context.controller,check=()=>{actionEnvironment();if(context.closed||!context.current()||ack!==context.ack||!typedActionParentCurrent(action))throw abort();};
 let enumeration,restoreCensus,ticket,pin,branches,annotationBacking,freeformBackings,metadataBackings,steps=0;
 try{
  check();const bound=sum(parent.shape.maxOwnStringKeys,ack.shape.maxOwnStringKeys,64),units=sum(parent.shape.maxOwnKeyUnits,ack.shape.maxOwnKeyUnits,1024);
  enumeration=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:owner.priority,reservation:{readers:0,transientBytes:sum(integer(64*bound),integer(2*units),1024),retainedBytes:0,rowSlots:sum(integer(2*bound),16),keySlots:sum(bound,16)}});evictCachesForCapacity(enumeration,owner);await wait(enumeration.ready,controller.signal);check();
  const workspace=parent.workspace,state=own(workspace,'state')?.value,events=own(workspace,'events')?.value;if(!state||!Array.isArray(events))throw unavailable();
  const rootKeys=ownKeys(workspace).length,stateKeys=ownKeys(state).length,viewKeys=ownKeys(state.view??{}).length,K=sum(rootKeys,stateKeys,viewKeys,ack.shape.totalOwnKeys,64),N=sum(events.length,1),ackCost=workspaceSourceReservation(ack.shape);
  // The ORIGINAL plain selection reducer ends String(name) with slice(0,200).
  // Only its temporary coercion is unbounded (funded below from native D*H).
  // Its retained output is <=200 UTF16 units + 4 selection own fields and an
  // optional 7-field inspection context; the full raw name stays in native ACK.
  const selectionNameUnits=200;let selectionObjects=2,selectionProperties=11,selectionFocusUnits=0,anchorCount=0,segmentCount=0,selectionKeyUnits=0,maxSegmentKeys=0,maxSegmentKeyUnits=0;
  if(['annotation','removeAnnotation','updateAnnotation','restoreAnnotation'].includes(type)||type==='selection'&&event.payload?.kind){
   const payload=event.payload;anchorCount=payload.kind==='interval-set'&&Array.isArray(payload.intervals)&&payload.intervals.length>=1&&payload.intervals.length<=100?payload.intervals.length:1;
   const segments=state.sequenceRevision?.segments;
   let segmentProperties=0,segmentKeyUnits=0;
   if(Array.isArray(segments)){segmentCount=segments.length;for(const segment of segments){check();let count=0,units=0;if(typeof segment==='string'){count=segment.length;units=arrayKeyUnits(count);}else if(segment!==null&&typeof segment==='object'){const keys=ownKeys(segment);count=keys.length;for(const key of keys)units=sum(units,typeof key==='string'?key.length:0);}count=sum(count,4);units=sum(units,64);segmentProperties=sum(segmentProperties,count);segmentKeyUnits=sum(segmentKeyUnits,units);maxSegmentKeys=Math.max(maxSegmentKeys,count);maxSegmentKeyUnits=Math.max(maxSegmentKeyUnits,units);if(++steps>=owner.workQuantum){steps=0;await wait(owner.schedule(freeze({phase:'native-'+type+'-anchor-census'})),controller.signal);check();}}}
   else if(!state.sequenceRevision&&state.sequence.length){segmentCount=1;segmentProperties=9;segmentKeyUnits=128;maxSegmentKeys=9;maxSegmentKeyUnits=128;}
   if(type==='restoreAnnotation'&&!payload.anchor){
    const row=state.deletedAnnotations?.find(value=>value.id===payload.id),recorded=row?.anchor?.segments,A=Array.isArray(recorded)?recorded.length:0,R=segmentCount;
    restoreCensus=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:owner.priority,reservation:{readers:0,transientBytes:sum(integer(512*A),1024),retainedBytes:0,rowSlots:sum(integer(16*A),32),keySlots:sum(A,16)}});evictCachesForCapacity(restoreCensus,owner);await wait(restoreCensus.ready,controller.signal);check();
    const identities=new Map();let recordedKeys=0,recordedUnits=0,matches=0;
    if(Array.isArray(recorded))for(const segment of recorded){check();if(segment&&typeof segment==='object'){const keys=ownKeys(segment);recordedKeys=sum(recordedKeys,keys.length);for(const key of keys)recordedUnits=sum(recordedUnits,typeof key==='string'?key.length:0);identities.set(segment.id,sum(identities.get(segment.id)??0,1));}if(++steps>=owner.workQuantum){steps=0;await wait(owner.schedule(freeze({phase:'native-restoreAnnotation-recorded-census'})),controller.signal);check();}}
    if(Array.isArray(segments))for(const segment of segments){check();matches=sum(matches,identities.get(segment?.id)??0);if(++steps>=owner.workQuantum){steps=0;await wait(owner.schedule(freeze({phase:'native-restoreAnnotation-match-census'})),controller.signal);check();}}
    // Count every matching stable identity occurrence, including duplicates,
    // before original validation/maps/piece wrappers/sorts can allocate them.
    const pieces=row?.anchor?.kind==='boundary'?R:matches;
    segmentCount=sum(integer(8*pieces),integer(4*A),R);segmentProperties=sum(integer(8*pieces*maxSegmentKeys),integer(32*sum(A,R)),recordedKeys);segmentKeyUnits=sum(integer(8*pieces*maxSegmentKeyUnits),integer(2048*sum(A,R)),recordedUnits);maxSegmentKeys=Math.max(maxSegmentKeys,sum(segmentCount,32));maxSegmentKeyUnits=Math.max(maxSegmentKeyUnits,arrayKeyUnits(segmentCount),2048);
   }
   // Every original interval can copy every segment header. Nested metadata is
   // the unchanged native alias; all copied keys and neighbor/anchor wrappers
   // are nevertheless retained independently and charged before applyAction.
   selectionObjects=sum(4,integer(anchorCount*sum(segmentCount,4)));
   selectionProperties=sum(32,integer(anchorCount*sum(segmentProperties,24)));
   selectionKeyUnits=sum(1024,integer(anchorCount*sum(segmentKeyUnits,1024)));
   selectionFocusUnits=['annotation','removeAnnotation','updateAnnotation','restoreAnnotation'].includes(type)?0:payload.kind==='interval-set'?80:integer(16*ack.shape.bytes*ack.shape.maxDepth);
  }
  const cost=(bytes,rows)=>({readers:0,transientBytes:0,retainedBytes:bytes,rowSlots:rows,keySlots:0}),wrapperCost=cost(sum(integer(128*sum(rootKeys,stateKeys,2)),integer(16*N),2048),sum(integer(4*sum(rootKeys,stateKeys,2)),integer(2*N),32)),viewCost=cost(sum(integer(128*sum(viewKeys,ack.shape.totalOwnKeys,1)),1024),sum(integer(4*sum(viewKeys,ack.shape.totalOwnKeys,1)),16)),selectionCost=cost(sum(integer(128*selectionObjects),integer(64*selectionProperties),integer(2*sum(selectionNameUnits,selectionFocusUnits)),2048),sum(integer(8*selectionObjects),integer(2*selectionProperties),16)),hasPinned=(type==='view'?event.payload?.pinnedCards:type==='browse'?event.payload?.view?.pinnedCards:undefined)!==undefined;
  let overlayKeys=0,overlayKeyUnits=0;if(type==='overlay'){if(typeof state.overlays==='string'){overlayKeys=state.overlays.length;overlayKeyUnits=arrayKeyUnits(overlayKeys);}else if(state.overlays!==null&&typeof state.overlays==='object')for(const key of ownKeys(state.overlays)){check();overlayKeys=sum(overlayKeys,1);overlayKeyUnits=sum(overlayKeyUnits,typeof key==='string'?key.length:0);if(++steps>=owner.workQuantum){steps=0;await wait(owner.schedule(freeze({phase:'native-overlay-key-census'})),controller.signal);check();}}overlayKeys=sum(overlayKeys,1);overlayKeyUnits=sum(overlayKeyUnits,typeof event.payload?.key==='string'?event.payload.key.length:integer(16*ack.shape.bytes*ack.shape.maxDepth));}
  const overlayCost=cost(sum(integer(128*overlayKeys),integer(2*overlayKeyUnits),1024),sum(integer(8*overlayKeys),16));
  const overlayShape=type==='overlay'?overlayActionShape(viewActionShape(parent.shape,ack.shape,N,[ownKeys(workspace),ownKeys(state),ownKeys(state.view??{})]),overlayKeys,overlayKeyUnits):null;
  const isFreeform=type==='freeformAnnotation'||type==='removeFreeformAnnotation',freeformCount=isFreeform?sum(state.freeformAnnotations?.length??0,type==='freeformAnnotation'?1:0):0,freeformRosterCost=cost(sum(integer(64*freeformCount),512),sum(integer(8*freeformCount),32)),freeformNodeCost=cost(sum(integer(2*ackCost.retained.retainedBytes),8192),sum(integer(2*ackCost.retained.rowSlots),128));
  const annotationCount=type==='annotation'||type==='restoreAnnotation'?sum(state.annotations.length,1):type==='removeAnnotation'||type==='updateAnnotation'?state.annotations.length:0,deletedCount=type==='removeAnnotation'?sum(state.deletedAnnotations?.length??0,1):type==='restoreAnnotation'?(state.deletedAnnotations?.length??0):0,deletedRosterCost=cost(sum(integer(32*deletedCount),256),sum(integer(4*deletedCount),16)),annotationRosterCost=cost(sum(integer(32*annotationCount),256),sum(integer(4*annotationCount),16)),annotationNodeCost=cost(sum(selectionCost.retainedBytes,ackCost.retained.retainedBytes,['removeAnnotation','updateAnnotation','restoreAnnotation'].includes(type)?sum(integer(512*parent.shape.maxOwnStringKeys),integer(8*parent.shape.maxOwnKeyUnits)):0,4096),sum(selectionCost.rowSlots,ackCost.retained.rowSlots,['removeAnnotation','updateAnnotation','restoreAnnotation'].includes(type)?integer(32*parent.shape.maxOwnStringKeys):0,64));
  const anchoredShape=anchorCount?anchoredActionShape(viewActionShape(parent.shape,ack.shape,N,[ownKeys(workspace),ownKeys(state),ownKeys(state.view??{})]),parent.anchorSourceShape??parent.shape,anchorCount,selectionFocusUnits,segmentCount,selectionObjects,selectionProperties,selectionKeyUnits,maxSegmentKeys,maxSegmentKeyUnits):null;
  const metadataField={rename:'name',browse:'browseLocation',bookmark:'versionBookmarks',removeBookmark:'versionBookmarks',analysis:'analyses',research:'researchRuns'}[type],metadataValue=metadataField&&state[metadataField],metadataCount=metadataAction(type)?(Array.isArray(metadataValue)||type==='research'&&typeof metadataValue==='string'?metadataValue.length:0)+(['bookmark','analysis','research'].includes(type)?1:0):0,payloadRootKeys=metadataAction(type)&&event.payload&&typeof event.payload==='object'?ownKeys(event.payload).length:0;
  const metadataCost=cost(sum(integer(64*metadataCount),2048),sum(integer(8*metadataCount),32)),metadataNodeCost=cost(sum(integer(64*sum(payloadRootKeys,8)),1024),sum(integer(4*sum(payloadRootKeys,8)),16));
  const retainedBytes=sum(wrapperCost.retainedBytes,metadataAction(type)?metadataCost.retainedBytes:0,['bookmark','analysis','research'].includes(type)?metadataNodeCost.retainedBytes:0,['view','browse'].includes(type)?viewCost.retainedBytes:type==='overlay'?overlayCost.retainedBytes:isFreeform?sum(freeformRosterCost.retainedBytes,type==='freeformAnnotation'?freeformNodeCost.retainedBytes:0):type==='annotation'?sum(annotationRosterCost.retainedBytes,annotationNodeCost.retainedBytes):['removeAnnotation','updateAnnotation','restoreAnnotation'].includes(type)?sum(annotationRosterCost.retainedBytes,type!=='updateAnnotation'?deletedRosterCost.retainedBytes:0,annotationNodeCost.retainedBytes):selectionCost.retainedBytes,hasPinned?ackCost.retained.retainedBytes:0),retainedRows=sum(wrapperCost.rowSlots,metadataAction(type)?metadataCost.rowSlots:0,['bookmark','analysis','research'].includes(type)?metadataNodeCost.rowSlots:0,['view','browse'].includes(type)?viewCost.rowSlots:type==='overlay'?overlayCost.rowSlots:isFreeform?sum(freeformRosterCost.rowSlots,type==='freeformAnnotation'?freeformNodeCost.rowSlots:0):type==='annotation'?sum(annotationRosterCost.rowSlots,annotationNodeCost.rowSlots):['removeAnnotation','updateAnnotation','restoreAnnotation'].includes(type)?sum(annotationRosterCost.rowSlots,type!=='updateAnnotation'?deletedRosterCost.rowSlots:0,annotationNodeCost.rowSlots):selectionCost.rowSlots,hasPinned?ackCost.retained.rowSlots:0),reservation={readers:0,transientBytes:sum(ackCost.reservation.transientBytes,integer(256*K),integer(32*N),type!=='view'?integer(16*ack.shape.bytes*ack.shape.maxDepth):0,anchorCount?selectionCost.retainedBytes:0,type==='overlay'?overlayCost.retainedBytes:0),retainedBytes,rowSlots:sum(retainedRows,integer(4*K),integer(2*N),anchorCount?selectionCost.rowSlots:0,annotationCount?annotationRosterCost.rowSlots:0,type==='overlay'?overlayCost.rowSlots:0),keySlots:sum(integer(4*K),anchorCount?integer(2*selectionProperties):0,annotationCount,deletedCount,overlayKeys,freeformCount,64)};
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:owner.priority,reservation});evictCachesForCapacity(ticket,owner);await wait(ticket.ready,controller.signal);check();
  // The unchanged supported typed reducer runs only after its whole native input,
  // metadata enumeration and complete output/scratch have been admitted.
  const nextState=metadataAction(type)?applyOwnedWorkspaceMetadataAction(state,event):applyAction(state,event);check();if(nextState.tracks!==state.tracks)throw unavailable();
  const nextEvents=[...events,event],next={...workspace,state:nextState,events:nextEvents,revision,updatedAt:event.time};
  // Freeze only newly constructed branches. Existing scientific branches remain
  // the original frozen native aliases under the shared payload backing pins.
  const frames=[{value:nextState,keys:ownKeys(nextState),index:0}];steps=0;
  while(frames.length){check();if(++steps>=owner.workQuantum){steps=0;await wait(owner.schedule(freeze({phase:'native-'+action.type+'-action-freeze'})),controller.signal);check();}const frame=frames.at(-1);if(frame.index===frame.keys.length){freeze(frame.value);frames.pop();continue;}const value=frame.value[frame.keys[frame.index++]];if(value&&typeof value==='object'&&!Object.isFrozen(value))frames.push({value,keys:ownKeys(value),index:0});}
  freeze(nextEvents);freeze(next);check();let shape=(['removeAnnotation','updateAnnotation','restoreAnnotation'].includes(type)?overlayActionShape(anchoredShape,sum(parent.shape.maxOwnStringKeys,16),sum(parent.shape.maxOwnKeyUnits,256)):null)??anchoredShape??overlayShape??(isFreeform?freeformActionShape(parent.shape,ack.shape,N,[ownKeys(next),ownKeys(nextState),ownKeys(nextState.view??{})],freeformCount):null)??viewActionShape(parent.shape,ack.shape,N,[ownKeys(next),ownKeys(nextState),ownKeys(nextState.view??{}),ownKeys(nextState.selection??{})]);check();if(metadataAction(type))shape=overlayActionShape(shape,sum(metadataCount,payloadRootKeys,16),sum(arrayKeyUnits(metadataCount),ack.shape.maxOwnKeyUnits,512));pin=ticket.retainPhysical({token:freeze({}),cost:wrapperCost});branches={};
  const retainBranch=(field,root,created,amount)=>{const previous=parent.branchBackings?.[field];if(previous&&previous.root===root){previous.references++;branches[field]=previous;}else if(created){branches[field]={root,references:1,pin:ticket.retainPhysical({token:freeze({}),cost:amount})};}else branches[field]=null;};
  for(const field of ['name','browseLocation','versionBookmarks','analyses','researchRuns'])retainBranch(field,nextState[field],metadataField===field,metadataCost);
  retainBranch('view',nextState.view,['view','browse'].includes(type),viewCost);retainBranch('selection',nextState.selection,type==='selection',selectionCost);retainBranch('pinned',nextState.view?.pinnedCards,hasPinned,ackCost.retained);
  retainBranch('overlays',nextState.overlays,type==='overlay',overlayCost);
  retainBranch('annotations',nextState.annotations,['annotation','removeAnnotation','updateAnnotation','restoreAnnotation'].includes(type),annotationRosterCost);
  retainBranch('deletedAnnotations',nextState.deletedAnnotations,(type==='removeAnnotation'||type==='restoreAnnotation')&&nextState.deletedAnnotations!==state.deletedAnnotations,deletedRosterCost);
  retainBranch('freeformAnnotations',nextState.freeformAnnotations,isFreeform,freeformRosterCost);
  freeformBackings=isFreeform?[]:parent.freeformBackings??null;for(const row of parent.freeformBackings??[]){if(!isFreeform||nextState.freeformAnnotations.includes(row.root)){row.references++;if(isFreeform)freeformBackings.push(row);}}
  if(type==='freeformAnnotation')freeformBackings.push({root:nextState.freeformAnnotations.at(-1),references:1,pin:ticket.retainPhysical({token:freeze({}),cost:freeformNodeCost})});
  if(type==='annotation'||type==='updateAnnotation'||type==='restoreAnnotation'||type==='removeAnnotation'&&(nextState.deletedAnnotations?.length??0)>(state.deletedAnnotations?.length??0)){annotationBacking={pin:ticket.retainPhysical({token:freeze({}),cost:annotationNodeCost}),root:type==='updateAnnotation'?nextState.annotations.find(value=>value.id===event.payload.id):type==='annotation'||type==='restoreAnnotation'?nextState.annotations.at(-1):nextState.deletedAnnotations.at(-1),previous:parent.annotationBacking,references:1};if(parent.annotationBacking)parent.annotationBacking.references++;}else if(parent.annotationBacking){annotationBacking=parent.annotationBacking;annotationBacking.references++;}
  metadataBackings={bookmarks:['bookmark','removeBookmark'].includes(type)?[]:parent.metadataBackings?.bookmarks??[],analyses:parent.metadataBackings?.analyses??null,researchRuns:parent.metadataBackings?.researchRuns??null};
  for(const field of ['analyses','researchRuns'])if(metadataBackings[field])metadataBackings[field].references++;
  for(const row of parent.metadataBackings?.bookmarks??[])if(!['bookmark','removeBookmark'].includes(type)||nextState.versionBookmarks?.includes(row.root)){row.references++;if(['bookmark','removeBookmark'].includes(type))metadataBackings.bookmarks.push(row);}
  if(type==='bookmark')metadataBackings.bookmarks.push({root:nextState.versionBookmarks.at(-1),references:1,pin:ticket.retainPhysical({token:freeze({}),cost:metadataNodeCost})});
  if(type==='analysis'||type==='research'){const field=type==='analysis'?'analyses':'researchRuns',previous=metadataBackings[field];metadataBackings[field]={pin:ticket.retainPhysical({token:freeze({}),cost:metadataNodeCost}),previous,references:1};}
  const backing={pin:ack.pin,previous:parent.backing,references:1};parent.backing.references++;
  // Only this admitted typed native ACK constructor can qualify a new run row.
  // Existing rows keep their original proof; an equal ID or caller DTO cannot mint one.
  if(type==='analysis'||type==='research'){
   const field=type==='analysis'?'analyses':'researchRuns',rows=own(nextState,field)?.value,index=rows.length-1,row=own(rows,String(index))?.value;
   if(row&&typeof row==='object'){const manifest=own(row,'manifest')?.value;parent.nativeRuns.set(row,freeze({field,index,manifest,result:own(row,'result')?.value,counts:typedRunConstructionBounds(ack.shape)}));if(manifest&&typeof manifest==='object')parent.nativeRunManifests.set(manifest,parent.nativeRunManifests.has(manifest)?null:row);}
  }
  const record={owner,context,nativeBodyRetained:parent.nativeBodyRetained,transcriptLineage:neutralTranscriptEvent(event)?parent.transcriptLineage:Symbol('native-transcript-source'),sourceQualified:true,data:next,workspace:next,shape,anchorSourceShape:parent.anchorSourceShape??parent.shape,wrapperPin:pin,branchBackings:branches,backing,annotationBacking,freeformBackings,metadataBackings,metadata:context.metadata,nativeTracks:parent.nativeTracks,nativeRuns:parent.nativeRuns,nativeRunManifests:parent.nativeRunManifests,retirement:new AbortController(),retired:false,references:1,live:true,committed:false,rawBytes:null,validUTF8:false};
  pin=null;branches=null;annotationBacking=null;freeformBackings=null;metadataBackings=null;context.ack=null;context.record=record;sources.set(next,record);owner.records.add(record);return next;
 }finally{pin?.release();releaseMetadataBackings(metadataBackings);releaseBacking(annotationBacking);for(const row of freeformBackings??[])releaseBranch(row);if(branches)for(const field of branchFields)releaseBranch(branches[field]);finish(ticket);finish(restoreCensus);finish(enumeration);}
}

const followingFields=freeze(['center','span','camera','rotation','sceneLevel','geneView','strand']);
async function validateFullNativeAction(context,data,workspace,signal){
 const action=context.action,parent=action.parent,owner=context.owner,event=own(data,'event')?.value,type=own(event??{},'type')?.value,id=own(event??{},'id')?.value,actor=own(event??{},'userId')?.value,revision=own(event??{},'revision')?.value;
 const check=()=>{if(context.closed||!context.current()||(parent?!(action.nativeOrigin==='durable-document-post'?documentRecordCurrent(parent):recordCurrent(parent)):!['native-load-post','native-current-retained-undo-post','native-current-action-post'].includes(action.nativeOrigin)))throw abort();};check();
 if((retainedUndoAction(action)||['durable-document-post','native-current-action-post'].includes(action.nativeOrigin)?false:ownedWorkspaceEventProtocol(type)?.mode!=='workspace')||typeof id!=='string'||typeof actor!=='string'||!Number.isSafeInteger(revision)||revision<1||revision>workspace.revision||!arrayIsArray(workspace.events))throw unavailable();
 if(eventReadAction(action)){if(revision!==parent.workspace.revision+1||own(data,'revision')?.value!==revision||action.nativeOrigin!=='committed-next-event-get'&&(type!==action.type||id!==action.id))throw unavailable();}
 else if(retainedUndoAction(action)){if(id!==action.id||actor!==owner.actorId||!sameUndoRequest(event,action.request,owner.actorId))throw unavailable();}
 else if(type!==action.type||id!==action.id||actor!==owner.actorId)throw unavailable();
 let matched=false,steps=0;for(const row of workspace.events){check();if(row&&own(row,'id')?.value===id&&own(row,'type')?.value===type&&own(row,'userId')?.value===actor&&own(row,'revision')?.value===revision){matched=true;break;}if(++steps>=owner.workQuantum){steps=0;await wait(owner.schedule(freeze({phase:'native-workspace-action-prefix'})),signal);check();}}
 if(!matched)throw unavailable();check();action.type=type;action.id=id;action.fullWorkspace=true;
}
async function prepareNativeFollowing(context,workspace,signal){
 const actor=context.readFollowing();if(typeof actor!=='string'||!arrayIsArray(workspace.events)||!Number.isSafeInteger(workspace.revision))return null;const patch=create(null),owner=context.owner,start=context.fromRevision??context.action?.parent.workspace.revision??0,limit=Math.min(workspace.events.length,workspace.revision);let browse=null,hasView=false,steps=0;
 const check=()=>{if(context.closed||!context.current())throw abort();};
 for(let index=start;index<limit;index++){check();const event=workspace.events[index];if(own(event??{},'userId')?.value===actor){const type=own(event,'type')?.value,payload=own(event,'payload')?.value;if(type==='browse')browse=payload;const view=type==='view'?payload:type==='browse'?own(payload??{},'view')?.value:null;if(view&&typeof view==='object')for(const key of followingFields){const field=own(view,key);if(field&&Object.hasOwn(field,'value')){patch[key]=field.value;hasView=true;}}}if(++steps>=owner.workQuantum){steps=0;await wait(owner.schedule(freeze({phase:'native-workspace-following-prefix'})),signal);check();if(context.readFollowing()!==actor)return null;}}
 check();if(context.readFollowing()!==actor||!hasView&&!browse)return null;return freeze({actor,fromRevision:start,throughRevision:workspace.revision,view:hasView?freeze(patch):null,browse});
}

export async function readWorkspacePublicationResponse(response,cap,{signal,onCancelledCleanup}={}){
 const context=contexts.get(cap);if(!context||!context.transportStarted)throw unavailable();
 const owner=context.owner,scope=owner.scope,controller=new AbortController();
 const typedView=context.action?.type==='view',cancellation=()=>typedView?(controller.signal.aborted?controller.signal.reason:new DOMException('Workspace VIEW source is no longer current.','AbortError')):abort();
 const stop=()=>controller.abort(typedView?(context.controller.signal.aborted?context.controller.signal.reason:signal?.reason):undefined);context.controller.signal.addEventListener('abort',stop,{once:true});signal?.addEventListener('abort',stop,{once:true});if(context.controller.signal.aborted||signal?.aborted)stop();
 const current=()=>!controller.signal.aborted&&context.current();
 let ticket,comparison,cacheTicket,cachePin,reader,stream,buffer,transportBytes,body,used=0,confirmed=false,pin,followingPin,byteTicket,byteLoan,sourceLoan,comparisonSignal,prefetched=false,prepaidBytes=0,readErrored=false,navigationHint;
 const readChunk=()=>apply(read,reader,[]).catch(error=>{readErrored=true;throw error;});
 try{
  stream=apply(bodyOf,response,[]);if(!current())throw cancellation();const shape=shapeOf(response,(context.action||context.nativeLegacyUndo||context.nativeConflictResolution)&&(response.ok||response.headers.get('x-biolens-action-ack-shape'))?'x-biolens-action-ack-shape':header),construction=!context.action&&!context.nativeLegacyUndo&&!context.nativeConflictResolution&&!context.nativeRecoveryOperation&&!context.nativeTrackImport?'native-dfs':'legacy',cost=workspaceSourceReservation(shape,{following:typeof context.readFollowing==='function',construction});
  if(context.nativeBirth?.reloadHandoff&&(shape.bytes>2048||shape.totalOwnKeys>32||shape.maxDepth>3))throw unavailable();
  const previousSource=owner.current;
  // A navigation hint only, never a workspace candidate or source certificate.
  // Count the mandatory paid FULL native backing, not optional caches/other work.
  if(stream&&response.ok&&context.workspaceChoice&&!context.action&&!context.nativeBirth&&previousSource?.nativeBodyRetained&&previousSource.sourceQualified===true&&previousSource.data===previousSource.workspace&&previousSource.workspace?.id!==context.workspaceId&&privateCurrentNavigationBody(previousSource)){
   const retained=previousSource.nativeBodyRetained,capacities=[scope.ledger.diagnostics().capacity,owner.governor.diagnostics().capacity],dimensions=['transientBytes','retainedBytes','rowSlots','keySlots'];
   if(capacities.every(capacity=>dimensions.every(key=>cost.reservation[key]<=capacity[key]))&&capacities.some(capacity=>dimensions.some(key=>retained[key]>capacity[key]-cost.reservation[key]))){navigationHint=documentHandoffRequired(context.workspaceId);throw navigationHint;}
  }

  if(response.ok&&!context.action&&context.retainIdenticalCurrent&&previousSource?.validUTF8&&previousSource.cache?.bytes&&previousSource.shape.bytes===shape.bytes&&previousSource.workspace?.id===context.workspaceId&&previousSource.data===previousSource.workspace&&recordCurrent(previousSource)){
   const retained=workspaceSourceReservation(previousSource.shape).retained,capacity=scope.ledger.diagnostics().capacity;
   // Preserve the existing fitting-source/optional-cache eviction path. Only a
   // full graph reservation intrinsically unable to coexist with its actual
   // held native predecessor takes this separately funded byte-only stage.
   if(cost.reservation.rowSlots+retained.rowSlots>capacity.rowSlots||cost.reservation.retainedBytes+retained.retainedBytes>capacity.retainedBytes){
    previousSource.references++;sourceLoan=previousSource;byteLoan=previousSource.cache;byteLoan.references++;comparisonSignal=previousSource.retirement.signal;comparisonSignal.addEventListener('abort',stop,{once:true});if(comparisonSignal.aborted)stop();
    prepaidBytes=integer(2*shape.bytes);
    byteTicket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:owner.priority,reservation:{readers:0,transientBytes:integer(prepaidBytes+8192),retainedBytes:0,rowSlots:64,keySlots:64}});await wait(byteTicket.ready,controller.signal,cancellation);
    const compareCurrent=()=>current()&&recordCurrent(sourceLoan)&&!!byteLoan?.bytes;
    if(!compareCurrent())throw cancellation();buffer=new Uint8Array(shape.bytes);reader=apply(getReader,stream,[]);let identical=true,work=0;
    for(;;){
     if(!compareCurrent())throw cancellation();const next=await wait(readChunk(),controller.signal,cancellation);if(!compareCurrent())throw cancellation();
     if(next.done){confirmed=true;break;}if(!(next.value instanceof Uint8Array)||next.value.byteLength>shape.bytes-used)throw unavailable();buffer.set(next.value,used);
     for(let offset=0;offset<next.value.byteLength;offset++){if(next.value[offset]!==byteLoan.bytes[used+offset])identical=false;if(++work>=owner.workQuantum){work=0;await wait(owner.schedule(freeze({phase:'native-identical-byte-compare'})),controller.signal,cancellation);if(!compareCurrent())throw cancellation();}}
     used+=next.value.byteLength;
    }
    if(used!==shape.bytes)throw unavailable();if(!compareCurrent())throw cancellation();
    if(identical){sourceLoan.references++;context.reusedRecord=sourceLoan;return sourceLoan.workspace;}
    // A mismatch never promotes the cached source. Keep the admitted incoming
    // buffer until the ORIGINAL full graph/parser grant or cancellation clears
    // it. Transfer only its two byte-buffer terms, not construction/row costs.
    prefetched=true;comparisonSignal.removeEventListener('abort',stop);comparisonSignal=null;const oldCache=byteLoan,oldSource=sourceLoan;byteLoan=null;sourceLoan=null;releaseRawCache(oldCache);owner.drop(oldSource);
   }
  }
  const reservation=prefetched?{...cost.reservation,transientBytes:integer(cost.reservation.transientBytes-prepaidBytes)}:cost.reservation;
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:owner.priority,reservation});
  evictCachesForCapacity(ticket,owner);
  await wait(ticket.ready,controller.signal,cancellation);if(!current())throw cancellation();comparison=context.action&&!context.action.fullWorkspace&&!eventReadAction(context.action)?null:prewarmTranscriptComparison(owner,context.workspaceId,shape);if(!prefetched)buffer=new Uint8Array(shape.bytes);
  if(!prefetched){reader=apply(getReader,stream,[]);
  for(;;){if(!current())throw cancellation();const next=await wait(readChunk(),controller.signal,cancellation);if(!current())throw cancellation();if(next.done){confirmed=true;break;}if(!(next.value instanceof Uint8Array)||next.value.byteLength>shape.bytes-used)throw unavailable();buffer.set(next.value,used);used+=next.value.byteLength;}}
  if(used!==shape.bytes)throw unavailable();let validUTF8=true;try{body=new TextDecoder('utf-8',{fatal:true}).decode(buffer);}catch{validUTF8=false;body=new TextDecoder('utf-8').decode(buffer);}transportBytes=buffer;buffer=null;
  // Preserve a notification refresh's source epoch only after comparing the
  // ENTIRE actual valid-UTF8 native response with already-owned transport bytes.
  // No IDs/revisions or caller-supplied hashes can qualify an arbitrary clone.
  const previous=owner.current;
  if(!prefetched&&response.ok&&context.retainIdenticalCurrent&&validUTF8&&previous?.validUTF8&&previous.rawBytes&&previous.shape.bytes===shape.bytes&&previous.workspace?.id===context.workspaceId&&previous.data===previous.workspace&&recordCurrent(previous)){
   let identical=true;for(let offset=0;offset<transportBytes.length;){const end=Math.min(offset+owner.workQuantum,transportBytes.length);for(;offset<end;offset++)if(transportBytes[offset]!==previous.rawBytes[offset]){identical=false;break;}if(!identical)break;if(offset<transportBytes.length){await owner.schedule();if(!current()||!recordCurrent(previous))throw cancellation();if(!previous.rawBytes){identical=false;break;}}}
   if(identical&&current()&&recordCurrent(previous)){previous.references++;context.reusedRecord=previous;return previous.workspace;}
  }
  // Transport-byte retention is a separately funded, best-effort cache. It may
  // never wait on capacity or turn an otherwise fitting native read into error.
  const cacheCost={readers:0,transientBytes:0,retainedBytes:shape.bytes,rowSlots:16,keySlots:0};
  if(!context.action&&response.ok&&validUTF8&&owner.retainTransportBytes){const capacity=scope.ledger.diagnostics().capacity,large=cost.reservation.rowSlots+cost.retained.rowSlots>capacity.rowSlots||cost.reservation.retainedBytes+cost.retained.retainedBytes>capacity.retainedBytes;
   // This optional cache is part of the same foreground native construction.
   // Large sources cannot fund a second full graph for their own sync; inherit
   // that existing native priority for this 16-row byte cache only. Still skip
   // immediately if it cannot fit, and never wait/fail the native GET for it.
   cacheTicket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:large?owner.priority:'evidence',reservation:cacheCost});const state=cacheTicket.snapshot();if(state.status==='admitted'||state.status==='waiting'&&state.waitingFor==='confirmation'){await wait(cacheTicket.ready,controller.signal,cancellation);if(!current())throw cancellation();}else{finish(cacheTicket);cacheTicket=null;}}
  if(!cacheTicket)transportBytes=null;
  if(!current())throw cancellation();const data=parse(body);body=null;if(!current())throw cancellation();
  // Original HTTP errors without a workspace retain their exact server message;
  // they never become source candidates or trigger an unbudgeted r.json fallback.
  if(!response.ok&&!own(data,'workspace')?.value)return data;
  // Native JSON only: no arbitrary caller object can enter this source map.
  if(context.nativeBirth?.reloadHandoff&&response.ok){
   const original=context.nativeBirth;
   if(ownKeys(data).length!==7||response.status!==201||response.headers.get('x-biolens-import-receipt')!=='1'||data?.schema!=='biolens-durable-import-receipt/1'||data.requestId!==original.requestId||data.actor!==owner.actorId||typeof data.id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(data.id)||!Number.isSafeInteger(data.revision)||data.revision<0||data.sourceId!==original.sourceId||data.sourceRevision!==original.sourceRevision)throw unavailable();
   return freeze(data);
  }
  if(context.nativeBirth){
   const id=data&&own(data,'id')?.value;
   if(typeof id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(id)||!workspaceHasMember(data,owner.actorId)||['create','copy','import'].includes(context.nativeBirth.kind)&&own(data,'owner')?.value!==owner.actorId)throw unavailable();
   if(context.nativeBirth.kind==='copy'&&own(own(data,'parentProject')?.value??{},'id')?.value!==context.nativeBirth.sourceId)throw unavailable();
   context.workspaceId=id;
  }
  const nativeEvent=own(data,'event')?.value,fullWorkspace=!!context.action&&response.ok&&(context.action.fullWorkspace||eventReadAction(context.action)&&ownedWorkspaceEventProtocol(own(nativeEvent??{},'type')?.value)?.mode==='workspace'),errorWorkspace=!!context.action&&!response.ok&&!!own(data,'workspace')?.value,workspace=(data&&typeof data==='object'?own(data,'workspace')?.value:undefined)??data;if((!context.action||errorWorkspace||fullWorkspace)&&(!workspace||own(workspace,'id')?.value!==context.workspaceId||!workspaceHasMember(workspace,owner.actorId)))throw unavailable();
  if(context.nativeConflictResolution&&response.ok){
   const original=context.nativeConflictResolution,request=original.request,conflicts=own(workspace,'conflicts')?.value,events=own(workspace,'events')?.value;let conflict=null,steps=0;
   if(!arrayIsArray(conflicts)||!arrayIsArray(events))throw unavailable();
   for(const row of conflicts){if(own(row??{},'id')?.value===original.conflictId){if(conflict)throw unavailable();conflict=row;}if(++steps>=owner.workQuantum){steps=0;await wait(owner.schedule(freeze({phase:'native-conflict-resolution-receipt'})),controller.signal,cancellation);if(!current())throw cancellation();}}
   const receipt=own(conflict??{},'resolutionReceipt')?.value,reviewed=request.resolution==='apply-reviewed',revision=request.revision+(reviewed?2:1),event=own(events,String(revision-1))?.value;
   if(own(conflict??{},'status')?.value!=='resolved'||own(conflict,'resolvedBy')?.value!==owner.actorId||own(conflict,'resolution')?.value!==request.resolution||own(receipt??{},'schema')?.value!==1||own(receipt,'actor')?.value!==owner.actorId||own(receipt,'requestRevision')?.value!==request.revision||own(receipt,'resolution')?.value!==request.resolution||own(receipt,'resolutionEventId')?.value!==own(event??{},'id')?.value||typeof own(event??{},'id')?.value!=='string'||own(event,'type')?.value!=='conflictResolution'||own(event,'userId')?.value!==owner.actorId||own(event,'revision')?.value!==revision||!Number.isSafeInteger(own(workspace,'revision')?.value)||workspace.revision<revision||own(event.payload??{},'id')?.value!==original.conflictId||own(event.payload??{},'resolution')?.value!==request.resolution||own(event.payload??{},'parentRevision')?.value!==own(conflict,'parentRevision')?.value)throw unavailable();
   if(reviewed){const edit=own(events,String(request.revision))?.value;if(own(edit??{},'id')?.value!==own(receipt,'editEventId')?.value||typeof own(edit??{},'id')?.value!=='string'||own(edit,'type')?.value!=='edit'||own(edit,'userId')?.value!==owner.actorId||own(edit,'revision')?.value!==request.revision+1||own(edit.payload??{},'conflictId')?.value!==original.conflictId||own(edit.payload??{},'start')?.value!==request.payload?.start||own(edit.payload??{},'end')?.value!==request.payload?.end)throw unavailable();}else if(own(receipt,'editEventId')?.value!==null)throw unavailable();
  }
  if(context.nativeLegacyUndo&&response.ok){
   const event=own(data,'event')?.value,revision=own(event??{},'revision')?.value,id=own(event??{},'id')?.value,type=own(event??{},'type')?.value,events=own(workspace,'events')?.value;
   if(typeof id!=='string'||!id||typeof type!=='string'||own(event,'userId')?.value!==owner.actorId||!Number.isSafeInteger(revision)||revision<1||own(workspace,'revision')?.value!==revision||!arrayIsArray(events))throw unavailable();
   const original=own(events,String(revision-1))?.value,link=context.nativeLegacyUndo.request.redo===true?'redoOf':'undoOf';
   if(own(original??{},'id')?.value!==id||own(original,'type')?.value!==type||own(original,'revision')?.value!==revision||own(original,'userId')?.value!==owner.actorId||typeof own(event,link)?.value!=='string'||own(original,link)?.value!==own(event,link)?.value)throw unavailable();
  }
  if(context.nativeTrackImport&&response.ok){
   const revision=context.nativeTrackImport.revision+1,events=own(workspace,'events')?.value,event=arrayIsArray(events)?own(events,String(revision-1))?.value:null;
   if(own(workspace,'revision')?.value!==revision||!event||own(event,'type')?.value!=='batch'||own(event,'revision')?.value!==revision||own(event,'userId')?.value!==owner.actorId||typeof own(event,'id')?.value!=='string')throw unavailable();
  }
  if((errorWorkspace||fullWorkspace)&&(!Number.isSafeInteger(workspace.revision)||workspace.revision<(context.action.baselineRevision??context.action.parent.workspace.revision)))throw unavailable();
  if(fullWorkspace)await validateFullNativeAction(context,data,workspace,controller.signal);
  if(data!==workspace&&cacheTicket){finish(cacheTicket);cacheTicket=null;transportBytes=null;}
  const workingState=own(workspace,'state')?.value,workingTracks=workingState&&own(workingState,'tracks')?.value,workingAnalyses=workingState&&own(workingState,'analyses')?.value,workingResearch=workingState&&own(workingState,'researchRuns')?.value;
  if(construction==='native-dfs'&&(arrayIsArray(workingAnalyses)&&workingAnalyses.length+1>shape.maxOwnStringKeys||arrayIsArray(workingResearch)&&workingResearch.length+1>shape.maxOwnStringKeys))throw unavailable();
  const runMemberBound=construction==='native-dfs'?workspaceNativeRunMemberBound(shape):Infinity,nativeTracks=new WeakSet(),nativeRuns=new WeakMap(),nativeRunManifests=new WeakMap(),frames=[runConstructionFrame(data,ownKeys(data))];let steps=0,runMemberCount=0;
  while(frames.length){
   if(!current())throw cancellation();
   if(++steps>owner.workQuantum){steps=1;await wait(owner.schedule(),controller.signal,cancellation);if(!current())throw cancellation();}
   const frame=frames.at(-1);if(frame.index===frame.keys.length){const counts=finishRunConstructionFrame(frame);if(frame.member){nativeRuns.set(frame.value,freeze({...frame.member,counts}));const manifest=frame.member.manifest;if(manifest&&typeof manifest==='object')nativeRunManifests.set(manifest,nativeRunManifests.has(manifest)?null:frame.value);}freeze(frame.value);frames.pop();continue;}
   const key=frame.keys[frame.index++],value=frame.value[key];runConstructionField(frame,key,value);if(value&&typeof value==='object'){if(frame.value===workingTracks)apply(weakSetAdd,nativeTracks,[value]);let member;if(arrayIsArray(frame.value)&&(frame.value===workingAnalyses||frame.value===workingResearch)&&typeof key==='string'&&Number.isSafeInteger(Number(key))&&String(Number(key))===key&&Number(key)>=0&&Number(key)<frame.value.length){if(++runMemberCount>runMemberBound)throw unavailable();member={field:frame.value===workingAnalyses?'analyses':'researchRuns',index:Number(key),manifest:own(value,'manifest')?.value,result:own(value,'result')?.value};}frames.push(runConstructionFrame(value,ownKeys(value),frame,member));}
  }
  if(!current())throw cancellation();pin=ticket.retainPhysical({token:freeze({}),cost:cost.retained});
  if(context.action&&!errorWorkspace&&!fullWorkspace){context.ack={data,shape,pin};pin=null;return data;}
  const following=typeof context.readFollowing==='function'?await prepareNativeFollowing(context,workspace,controller.signal):null;if(following)followingPin=ticket.retainPhysical({token:freeze({}),cost:cost.following});
  if(cacheTicket)cachePin=cacheTicket.retainPhysical({token:freeze({}),cost:cacheCost});
  const transcriptLineage=await nativeTranscriptLineage(owner,workspace,shape,comparison,controller.signal,()=>{if(!current())throw cancellation();});
  const cache=cachePin?{bytes:transportBytes,pin:cachePin,references:1}:null;
  const record={owner,context,nativeBodyRetained:cost.retained,transcriptLineage,sourceQualified:true,data,rawBytes:transportBytes,cache,validUTF8,workspace,shape,pin,backing:{pin,previous:null,references:1},metadata:context.metadata,following,followingPin,nativeTracks,nativeRuns,nativeRunManifests,retirement:new AbortController(),retired:false,references:1,live:true,committed:false};pin=null;followingPin=null;cachePin=null;transportBytes=null;context.record=record;sources.set(workspace,record);owner.records.add(record);
  // Full native child data no longer aliases its temporary validation parent.
  // The workflow releases that older response only after replacing its own alias.
  if(context.action?.nativeOrigin==='durable-document-post'&&context.action.parentHeld){context.action.parentHeld=false;owner.drop(context.action.parent);context.action.parent=null;}return data;
 }finally{
  context.controller.signal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);comparisonSignal?.removeEventListener('abort',stop);comparisonSignal=null;buffer=null;transportBytes=null;body=null;const oldCache=byteLoan,oldSource=sourceLoan;byteLoan=null;sourceLoan=null;releaseRawCache(oldCache);if(oldSource)owner.drop(oldSource);byteTicket?.release();pin?.release();followingPin?.release();cachePin?.release();finish(comparison?.ticket);comparison=null;finish(cacheTicket);ticket?.release();
  if(!confirmed&&stream){try{await apply(reader?cancel:cancelStream,reader??stream,[]);confirmed=true;try{onCancelledCleanup?.();}catch{}}catch{}}
  if(reader)try{apply(unlock,reader,[]);}catch{confirmed=false;readErrored=false;}
  if(confirmed||readErrored||!stream){byteTicket?.finish();ticket?.finish();finishTransport(context);if(navigationHint&&confirmed)documentHandoffs.add(navigationHint);}
 }
}
// PRIVATE scientific continuity, never a renewed native-head certificate. The
// server's original workspace history is append-only; only a complete genuine
// prefix and reviewed neutral tail can share this data-free identity.
function neutralTranscriptEvent(event){return event?.type==='view'||event?.type==='selection';}
async function neutralNativeTranscriptEvent(event,state,step){
 if(neutralTranscriptEvent(event))return true;
 const payload=event?.payload,type=event?.type;if(!['track','removeTrack','overlay'].includes(type)||!payload||typeof payload!=='object')return false;
 if(type==='track'&&payload.kind==='genes'||type==='overlay'&&payload.key==='genes')return false;
 const id=type==='overlay'?payload.key:payload.id;
 for(const track of state.tracks??[]){await step();if(track.kind==='genes'&&track.id===id)return false;}
 return true;
}
function prewarmTranscriptComparison(owner,workspaceId,shape){
 let prior=owner.current;if(!prior||prior.workspace?.id!==workspaceId||!privateCurrentNavigationBody(prior)||prior.generation!==owner.loadRef.current)return null;
 const before=prior.shape,parent=new WeakRef(prior);prior=null;
 const K=sum(before.totalOwnKeys,shape.totalOwnKeys,32),U=sum(before.totalOwnKeyUnits,shape.totalOwnKeyUnits),H=sum(before.maxDepth,shape.maxDepth,4);
 const reservation={readers:0,transientBytes:sum(integer(64*K),integer(2*U),integer(128*H)),retainedBytes:0,rowSlots:sum(integer(2*K),integer(4*H)),keySlots:K};
 return {parent,shape:before,ticket:owner.ledger.request({key:owner.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation})};
}
async function nativeTranscriptLineage(owner,workspace,shape,comparison,signal,check){
 let prior=owner.current;
 if(!prior||!comparison||comparison.parent.deref()!==prior||comparison.shape!==prior.shape||comparison.ticket.snapshot().status!=='admitted'||!privateCurrentNavigationBody(prior)||prior.workspace.id!==workspace.id||prior.generation!==owner.loadRef.current)return Symbol('native-transcript-source');
 let before=prior.workspace.events,after=workspace.events;const revision=prior.workspace.revision;
 if(!arrayIsArray(before)||!arrayIsArray(after)||before.length!==revision||after.length!==workspace.revision||after.length<before.length)return Symbol('native-transcript-source');
 prior.references++;let steps=0;const ticket=comparison.ticket;comparison=null;const stop=new AbortController(),retire=()=>stop.abort();signal.addEventListener('abort',retire,{once:true});prior.retirement.signal.addEventListener('abort',retire,{once:true});
 const current=()=>{check();if(stop.signal.aborted||owner.current!==prior||!privateCurrentNavigationBody(prior))throw abort();};
 const step=async()=>{current();if(++steps>=owner.workQuantum){steps=0;await wait(owner.schedule(freeze({phase:'native-transcript-prefix'})),stop.signal);current();}};
 try{
  current();for(let index=before.length;index<after.length;index++){await step();if(!await neutralNativeTranscriptEvent(after[index],prior.workspace.state,step))return Symbol('native-transcript-source');}
  // The optional ticket was requested in parallel with ORIGINAL stream/freeze
  // work. Only an ALREADY admitted ticket can reach this comparison; capacity
  // and confirmation waiters never delay original foreground native adoption.
  const equal=async(left,right)=>{const stack=[{left,right}];while(stack.length){await step();const frame=stack.at(-1);
   if(!frame.keys){if(Object.is(frame.left,frame.right)){stack.pop();continue;}if(!frame.left||!frame.right||typeof frame.left!=='object'||typeof frame.right!=='object'||arrayIsArray(frame.left)!==arrayIsArray(frame.right))return false;
    frame.keys=ownKeys(frame.left);const other=ownKeys(frame.right);if(frame.keys.length!==other.length)return false;for(let n=0;n<other.length;n++){await step();if(frame.keys[n]!==other[n])return false;}frame.index=0;}
   if(frame.index===frame.keys.length){stack.pop();continue;}const key=frame.keys[frame.index++];stack.push({left:own(frame.left,key)?.value,right:own(frame.right,key)?.value});
  }return true;};
  if(!await equal(prior.workspace.initial,workspace.initial))return Symbol('native-transcript-source');
  for(let index=0;index<after.length;index++){await step();const event=after[index];if(!event||event.revision!==index+1||typeof event.id!=='string')return Symbol('native-transcript-source');
   if(index<before.length){if(!await equal(before[index],event))return Symbol('native-transcript-source');}
   
  }
  if(after.length===before.length&&!await equal(prior.workspace.state,workspace.state))return Symbol('native-transcript-source');
  return prior.transcriptLineage;
 }finally{signal.removeEventListener('abort',retire);prior.retirement.signal.removeEventListener('abort',retire);const held=prior;before=null;after=null;workspace=null;prior=null;finish(ticket);owner.drop(held);}
}
export function readOwnedWorkspaceTranscriptSource(workspace,scope){
 const record=sources.get(workspace);workspace=null;
 if(!record||record.owner.scope.ledger!==scope?.ledger||record.owner.actorId!==scope?.actorId||record.owner.scope.sessionToken!==scope?.sessionToken||!(recordCurrent(record)||privateWorkingRecordCurrent(record)))return null;
 if(!record.transcriptLineage)return readOwnedWorkspacePublication(record.workspace,scope);
 const owner=record.owner,lineage=record.transcriptLineage,generation=record.generation;
 const current=()=>!!lineage&&owner.current?.transcriptLineage===lineage&&owner.loadRef.current===generation&&privateCurrentNavigationBody(owner.current);
 return freeze({origin:'PRIVATE-NATIVE-TRANSCRIPT-LINEAGE',sourceQualified:false,identity:lineage,counts:record.shape,enumerationBounds:freeze({maxOwnStringKeys:record.shape.maxOwnStringKeys,maxOwnKeyUnits:record.shape.maxOwnKeyUnits,maxOwnSymbols:0}),acquire:options=>acquireOriginalRunPurpose(record,{...options,transcriptLineage:lineage},record.sourceQualified===false),isCurrent:current});
}

export function readOwnedWorkspacePublication(workspace,scope){
 const record=sources.get(workspace);if(!record||record.owner.scope.ledger!==scope?.ledger||record.owner.actorId!==scope?.actorId||record.owner.scope.sessionToken!==scope?.sessionToken||!recordCurrent(record))return null;
 return freeze({counts:record.shape,get following(){return recordCurrent(record)?record.following??null:null;},enumerationBounds:freeze({maxOwnStringKeys:record.shape.maxOwnStringKeys,maxOwnKeyUnits:record.shape.maxOwnKeyUnits,maxOwnSymbols:0}),async acquire({signal}={}){
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native workspace cancellation signal required.');if(!recordCurrent(record)||signal?.aborted)throw abort();const owner=record.owner;let borrowedRecord=record,body=null,ticket,wrapper,transferred=false;record.references++;
  try{const estimate=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1});ticket=owner.ledger.request({key:owner.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:estimate.reservation});await wait(ticket.ready,signal?AbortSignal.any([signal,record.retirement.signal]):record.retirement.signal);if(!recordCurrent(record)||signal?.aborted)throw abort();wrapper=ticket.retainPhysical({token:freeze({}),cost:estimate.retainedCost});body=record.workspace;let released=false;
   const output=freeze({get workspace(){return body;},counts:record.shape,enumerationBounds:freeze({maxOwnStringKeys:record.shape.maxOwnStringKeys,maxOwnKeyUnits:record.shape.maxOwnKeyUnits,maxOwnSymbols:0}),retirementSignal:record.retirement.signal,isCurrent:()=>!released&&recordCurrent(borrowedRecord),release(){if(released)return;released=true;body=null;const held=borrowedRecord,pin=wrapper;borrowedRecord=null;wrapper=null;pin.release();owner.drop(held);}});transferred=true;return output;
  }finally{finish(ticket);if(!transferred){body=null;const held=borrowedRecord;borrowedRecord=null;wrapper?.release();if(held)owner.drop(held);}}
 }});
}

export function workspacePublicationScope(owner){return owners.get(owner)?.scope??null;}

// Confirmation only: no DTO registration or returned event/body alias. The
// original issuer supplies its JSON request; actual native membership, original
// session scope and a separately held current head are mandatory independently.
export async function confirmOwnedWorkspaceViewOutcome(workspace,scope,request,{isCurrent}={}){
 const record=sources.get(workspace);
 if(!record||record.owner.scope!==scope||!recordCurrent(record)||request?.type!=='view'||typeof request.id!=='string'||typeof isCurrent!=='function')return false;
 const descriptor=readOwnedWorkspacePublication(workspace,scope);if(!descriptor)return false;
 let held,ticket,steps=0;
 const check=()=>{actionEnvironment();if(!held?.isCurrent()||held.workspace!==workspace||!isCurrent())throw abort();};
 try{
  held=await descriptor.acquire();check();const owner=record.owner,shape=held.counts,K=sum(shape.totalOwnKeys,16),U=shape.totalOwnKeyUnits,F=sum(shape.maxDepth,4);
  // Same census-based temporary-frame accounting as native idempotent ACK
  // comparison. No stringify of a whole original payload or retained copy.
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:owner.priority,reservation:{readers:0,transientBytes:sum(integer(128*K),integer(2*U),integer(128*F),2048),retainedBytes:0,rowSlots:sum(integer(4*K),integer(4*F),32),keySlots:sum(integer(2*K),16)}});
  evictCachesForCapacity(ticket,owner);await wait(ticket.ready,held.retirementSignal);check();
  const step=async()=>{if(++steps<owner.workQuantum)return;steps=0;await wait(owner.schedule(freeze({phase:'native-confirmed-view-outcome'})),held.retirementSignal);check();};
  const events=own(workspace,'events')?.value;if(!arrayIsArray(events))return false;let matched=null;
  for(const event of events){check();if(own(event??{},'id')?.value===request.id){if(matched)return false;matched=event;}await step();}
  if(!matched||own(matched,'type')?.value!=='view'||own(matched,'userId')?.value!==scope.actorId)return false;
  const frames=[{left:own(matched,'payload')?.value,right:request.payload}];
  while(frames.length){check();const {left,right}=frames.pop();if(left===right)continue;
   if(left===null||right===null||typeof left!=='object'||typeof right!=='object'||arrayIsArray(left)!==arrayIsArray(right))return false;
   if(arrayIsArray(left)){
    if(left.length!==right.length)return false;
    for(let index=0;index<left.length;index++){check();const a=own(left,String(index)),b=own(right,String(index));if(!a||!b||!Object.hasOwn(a,'value')||!Object.hasOwn(b,'value'))return false;if(a.value!==b.value)frames.push({left:a.value,right:b.value});await step();}
   }else{
    const keys=ownKeys(left);let count=0,visited=0;
    // The issuer request is already JSON. Enumerate without allocating an
    // unbounded second own-key array from a mismatching candidate object.
    for(const key in right){if(++visited>shape.maxOwnStringKeys)return false;if(Object.hasOwn(right,key)&&++count>keys.length)return false;await step();}
    if(count!==keys.length)return false;
    for(const key of keys){check();const a=own(left,key),b=own(right,key);if(!a||!b||!Object.hasOwn(a,'value')||!Object.hasOwn(b,'value'))return false;if(a.value!==b.value)frames.push({left:a.value,right:b.value});await step();}
   }
  }
  check();return true;
 }catch{return false;}finally{finish(ticket);held?.release();}
}
// Exact canonical state only. Original historical purpose acquisition keeps its
// broader immutable-source lifetime; this descriptor independently fences the
// live head used by applicability/geometry producers.
export function readOwnedCanonicalWorkspaceStateSource(workspace,scope){
 const record=sources.get(workspace);workspace=null;
 if(!record||record.owner.scope!==scope||record.owner.scope.ledger!==scope?.ledger||record.owner.actorId!==scope?.actorId||record.owner.scope.sessionToken!==scope?.sessionToken)return null;
 const privateWorking=record.sourceQualified===false,current=()=>privateWorking?privateWorkingRecordCurrent(record):recordCurrent(record);
 if(!current())return null;
 return freeze({origin:privateWorking?'PRIVATE-CANONICAL-WORKING-STATE':'NATIVE-CANONICAL-STATE',sourceQualified:!privateWorking,counts:record.shape,retirementSignal:record.retirement.signal,isCurrent:current,acquire:options=>acquireOriginalRunPurpose(record,options,privateWorking)});
}
// Navigation captures the exact original canonical parent BEFORE its controller
// advances load generation. Afterwards this metadata gate checks the actual
// owner's generation; it grants no canonical/source promotion to the preview.
export function readOwnedWorkspaceNavigationSource(workspace,scope){
 const record=sources.get(workspace);workspace=null;
 if(!record||record.owner.scope!==scope)return null;
 const privateWorking=record.sourceQualified===false;if(!(privateWorking?privateWorkingRecordCurrent(record):recordCurrent(record)))return null;
 const owner=record.owner,workspaceId=record.workspace.id,generation=record.generation;
 const generationCurrent=expected=>{try{return Number.isSafeInteger(expected)&&owner.authCurrent()&&owner.loadRef.current===expected&&owner.workRef.current?.id===workspaceId&&workspaceHasMember(owner.workRef.current,owner.actorId)&&owner.ledger.owns(scope)&&owner.authCurrent()&&owner.loadRef.current===expected;}catch{return false;}};
 return freeze({origin:privateWorking?'PRIVATE-NAVIGATION-PARENT':'NATIVE-NAVIGATION-PARENT',counts:record.shape,generation,workspaceId,isGenerationCurrent:generationCurrent,acquire:options=>acquireOriginalRunPurpose(record,options,privateWorking)});
}
// Exact held body continuation after a navigation generation advance. This is
// PRIVATE immutable-source authority, never renewed canonical qualification.
// The old native record remains retired. A matching ID or caller support DTO
// cannot supply the original private capture membership or current body pointer.
export function readOwnedWorkspaceNavigationContinuation(workspace,scope,support){
 const record=originalRunPurposeRecords.get(support);
 if(!record||record.owner.scope!==scope||record.workspace!==workspace||record.owner.workRef.current!==workspace||support.isCurrent()!==true)return null;
 workspace=null;const owner=record.owner,workspaceId=record.workspace.id,generation=owner.loadRef.current;
 const generationCurrent=expected=>{try{return Number.isSafeInteger(expected)&&owner.authCurrent()&&owner.loadRef.current===expected&&owner.workRef.current?.id===workspaceId&&workspaceHasMember(owner.workRef.current,owner.actorId)&&owner.ledger.owns(scope)&&owner.authCurrent()&&owner.loadRef.current===expected;}catch{return false;}};
 if(!generationCurrent(generation))return null;
 return freeze({origin:record.sourceQualified===false?'PRIVATE-NAVIGATION-CONTINUATION-PARENT':'NAVIGATION-CONTINUATION-PARENT',counts:record.shape,generation,workspaceId,isGenerationCurrent:generationCurrent,acquire(options){if(!generationCurrent(generation)||owner.workRef.current!==record.workspace)return Promise.reject(abort());return acquireOriginalRunPurpose(record,options,record.sourceQualified===false,support);}});
}
export function readOwnedCurrentNavigationBodySource(workspace,scope){
 const record=sources.get(workspace);workspace=null;if(!record||record.owner.scope!==scope||!privateCurrentNavigationBody(record))return null;
 const owner=record.owner,workspaceId=record.workspace.id,generation=owner.loadRef.current;
 const generationCurrent=expected=>{try{return Number.isSafeInteger(expected)&&owner.authCurrent()&&owner.loadRef.current===expected&&owner.workRef.current?.id===workspaceId&&workspaceHasMember(owner.workRef.current,owner.actorId)&&owner.ledger.owns(scope)&&owner.authCurrent()&&owner.loadRef.current===expected;}catch{return false;}};
 let retired=false;const current=()=>{if(retired)return false;const ready=generationCurrent(generation)&&privateCurrentNavigationBody(record);if(!ready)retired=true;return ready;};
 return freeze({origin:'PRIVATE-CURRENT-NAVIGATION-PARENT',sourceQualified:false,counts:record.shape,generation,workspaceId,isCurrent:current,isGenerationCurrent:generationCurrent,acquire(options){if(!generationCurrent(generation)||!privateCurrentNavigationBody(record))return Promise.reject(abort());return acquireOriginalRunPurpose(record,options,false,null,true);}});
}
// Strict display projection of the actual current client body. Its PRIVATE
// branch never renews a retired native publication certificate.
export function readOwnedCurrentWorkspaceDisplaySource(workspace,scope){
 const native=readOwnedCanonicalWorkspaceStateSource(workspace,scope);if(native)return native;
 const source=readOwnedCurrentNavigationBodySource(workspace,scope),record=sources.get(workspace);workspace=null;if(!source||!record)return null;
 const current=()=>privateCurrentNavigationBody(record)&&record.owner.loadRef.current===source.generation;
 return freeze({origin:'PRIVATE-CURRENT-WORKSPACE-STATE',sourceQualified:false,counts:source.counts,isCurrent:current,async acquire({signal}={}){
  if(!current()||signal?.aborted)throw abort();const owner=record.owner,controller=new AbortController(),purpose={workspaceId:record.workspace.id,currentBody:record,stop:()=>controller.abort()};owner.runPurposes.add(purpose);let held=null,transferred=false;
  const cleanup=()=>{controller.abort();owner.runPurposes.delete(purpose);const support=held;held=null;support?.release();};
  try{held=await source.acquire({signal:signal?AbortSignal.any([signal,controller.signal]):controller.signal});if(!current()||controller.signal.aborted)throw abort();const output=freeze({get workspace(){return held?.workspace??null;},counts:source.counts,retirementSignal:controller.signal,isCurrent:()=>!!held&&!controller.signal.aborted&&current()&&held.isCurrent(),release:cleanup});transferred=true;return output;}finally{if(!transferred)cleanup();}
 }});
}
// Permission metadata only, used AFTER a dedicated PRIVATE fork control grant.
// It exposes no workspace/result/DNA and grants no native source identity. Its
// actual owner refs and publication retirement detect workspace/actor ABA;
// callers cannot replace those checks with an isCurrent callback.
export function readOwnedPrivateRunConsumerOwner(scope,workspaceId){
 const owner=scope&&typeof scope==='object'?scopeOwners.get(scope):null;
 if(!owner||owner.scope!==scope||typeof workspaceId!=='string')return null;
 {const record=owner.current;if(!record||record.workspace?.id!==workspaceId||!(recordCurrent(record)||privateWorkingRecordCurrent(record)||privateCurrentNavigationBody(record)))return null;}
 return privateActorWorkspacePurpose(owner,workspaceId);
}
// Permission only, called after the navigation metadata control grant. No body
// or scientific source is registered by this actor/workspace purpose.
export function readOwnedWorkspaceActorControlLedger(scope,workspaceId){
 const owner=scope&&typeof scope==='object'?scopeOwners.get(scope):null;
 if(!owner||owner.scope!==scope||owner.current?.workspace?.id!==workspaceId||!privateCurrentNavigationBody(owner.current))return null;
 return owner.ledger;
}
// Budget identity only, never a body/source/caller registration capability.
// Public immutable parsed caches may share one paid backing ONLY inside this
// exact App governor. A second App budget must fund its own original source.
export function readOwnedWorkspaceActorControlGovernor(scope,workspaceId){
 const owner=scope&&typeof scope==='object'?scopeOwners.get(scope):null;
 if(!owner||owner.scope!==scope||owner.current?.workspace?.id!==workspaceId||!privateCurrentNavigationBody(owner.current))return null;
 return owner.governor;
}
// Existing source-retirement signal only: no pre-admission purpose object or
// body alias. Used solely while an original constructor is waiting to be born.
export function readOwnedWorkspaceActorControlSignal(scope,workspaceId){
 const owner=scope&&typeof scope==='object'?scopeOwners.get(scope):null;
 if(!owner||owner.scope!==scope||owner.current?.workspace?.id!==workspaceId||!privateCurrentNavigationBody(owner.current))return null;
 return owner.current.retirement.signal;
}
export function readOwnedNavigationActorPurpose(scope,workspaceId){
 const owner=scope&&typeof scope==='object'?scopeOwners.get(scope):null;
 if(!owner||owner.scope!==scope||owner.current?.workspace?.id!==workspaceId||!privateCurrentNavigationBody(owner.current))return null;
 return privateActorWorkspacePurpose(owner,workspaceId);
}
function privateActorWorkspacePurpose(owner,workspaceId){
 const scope=owner.scope,controller=new AbortController();let released=false;const stop=()=>controller.abort(),purpose={workspaceId,stop};owner.runPurposes.add(purpose);
 const current=()=>{if(released||controller.signal.aborted)return false;let ready=false;try{const work=owner.workRef.current;ready=owner.authCurrent()&&work?.id===workspaceId&&workspaceHasMember(work,owner.actorId)&&owner.ledger.owns(scope)&&owner.authCurrent()&&owner.workRef.current?.id===workspaceId;}catch{}if(!ready)controller.abort();return ready&&!controller.signal.aborted;};
 return freeze({retirementSignal:controller.signal,isCurrent:current,release(){if(released)return;released=true;controller.abort();owner.runPurposes.delete(purpose);}});
}
// Acquisition is strict/current-native. Once acquired, immutable original run
// backing has its OWN actor/workspace purpose lifetime: a newer VIEW/head does
// not revoke a selected original snapshot or authorize it against live DNA.
async function acquireOriginalRunPurpose(record,{signal,transcriptLineage}={},privateWorking=false,retainedPurpose=null,currentBody=false,transcriptHeldPurpose=null,exactCurrentBody=false){
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original purpose cancellation signal required.');
 const permitted=transcriptHeldPurpose?originalRunPurposeRecords.get(transcriptHeldPurpose)===record&&transcriptHeldPurpose.isCurrent()&&record.owner.current?.transcriptLineage===record.transcriptLineage&&record.owner.loadRef.current===record.generation:currentBody?privateCurrentNavigationBody(record):retainedPurpose?originalRunPurposeRecords.get(retainedPurpose)===record&&retainedPurpose.isCurrent()===true&&record.owner.workRef.current===record.workspace:privateWorking?privateWorkingRecordCurrent(record):recordCurrent(record);
 if(!permitted||signal?.aborted)throw abort();retainedPurpose=null;transcriptHeldPurpose=null;
 // Capture the existing immutable backing NOW, while source mint authority is
 // current. Waiting for small wrapper metadata must not let an unrelated head
 // erase that already selected original. This shares its existing physical pin;
 // no payload copy, duplicate debit or zero-cost reservation is introduced.
 const owner=record.owner,workspaceId=record.workspace.id,controller=new AbortController();let released=false,ticket,wrapper,borrowedRecord=record,body=null,support=null,transferred=false;borrowedRecord.references++;record=null;
 const stop=()=>controller.abort(),purpose={workspaceId,stop,...(exactCurrentBody?{currentBody:borrowedRecord}:{}),...(transcriptLineage?{transcriptLineage}:{})};owner.runPurposes.add(purpose);signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();
 const current=()=>{if(released||controller.signal.aborted)return false;let ready=false;try{const work=owner.workRef.current;ready=(!exactCurrentBody||privateCurrentNavigationBody(borrowedRecord))&&(!transcriptLineage||owner.current?.transcriptLineage===transcriptLineage&&owner.loadRef.current===borrowedRecord.generation&&privateCurrentNavigationBody(owner.current))&&owner.authCurrent()&&work?.id===workspaceId&&workspaceHasMember(work,owner.actorId)&&owner.ledger.owns(owner.scope)&&owner.authCurrent()&&owner.workRef.current?.id===workspaceId;}catch{}if(!ready)controller.abort();return ready&&!controller.signal.aborted;};
 const release=()=>{if(released)return;released=true;controller.abort();owner.runPurposes.delete(purpose);signal?.removeEventListener('abort',stop);body=null;originalRunPurposeRecords.delete(support);support=null;const held=borrowedRecord,pin=wrapper;borrowedRecord=null;wrapper=null;pin?.release();owner.drop(held);};
 try{if(!current())throw abort();const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:exactCurrentBody?4:2});ticket=owner.ledger.request({key:owner.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});evictCachesForCapacity(ticket,owner);await wait(ticket.ready,controller.signal);if(!current())throw abort();wrapper=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});body=borrowedRecord.workspace;support=freeze({get workspace(){return body;},counts:borrowedRecord.shape,enumerationBounds:freeze({maxOwnStringKeys:borrowedRecord.shape.maxOwnStringKeys,maxOwnKeyUnits:borrowedRecord.shape.maxOwnKeyUnits,maxOwnSymbols:0}),retirementSignal:controller.signal,isCurrent:current,release});originalRunPurposeRecords.set(support,borrowedRecord);transferred=true;return support;}
 finally{finish(ticket);if(!transferred)release();}
}
export function readOwnedWorkspaceHistorySource(workspace,scope){
 const record=sources.get(workspace),source=readOwnedWorkspacePublication(workspace,scope);if(!record||!source)return null;
 return freeze({counts:record.shape,acquire:options=>acquireOriginalRunPurpose(record,options)});
}
// Separate PRIVATE history input: only the actual owner's committed immutable
// working body, never caller replay state or native current-source promotion.
export function readOwnedPrivateWorkspaceHistorySource(workspace,scope){
 const record=sources.get(workspace);
 if(!record||record.owner.scope.ledger!==scope?.ledger||record.owner.actorId!==scope?.actorId||record.owner.scope.sessionToken!==scope?.sessionToken||!privateWorkingRecordCurrent(record))return null;
 return freeze({origin:'private-working-history',counts:record.shape,acquire:options=>acquireOriginalRunPurpose(record,options,true)});
}
/** A native decoded (or admitted typed-ACK constructed) exact saved run row.
 * This borrows existing backing only; derivative allocations need their own admission.
 * There is deliberately no caller-facing proof registrar or ID-based promotion. */
export function readOwnedWorkspaceRun(row,workspace,scope){
 const record=sources.get(workspace),source=readOwnedWorkspacePublication(workspace,scope),proof=row&&typeof row==='object'?record?.nativeRuns?.get(row):null;
 if(!source||!proof)return null;
 const state=own(workspace,'state')?.value,rows=state&&own(state,proof.field)?.value;
 const current=()=>arrayIsArray(rows)&&own(state,proof.field)?.value===rows&&own(rows,String(proof.index))?.value===row&&own(row,'manifest')?.value===proof.manifest&&own(row,'result')?.value===proof.result;
 if(!current())return null;
 return freeze({counts:proof.counts,field:proof.field,async acquire({signal}={}){
  const support=await acquireOriginalRunPurpose(record,{signal});
  try{if(!support.isCurrent()||!current())throw abort();const counts=await refineRunConstructionCounts(row,proof.counts,{ledger:scope.ledger,signal:signal?AbortSignal.any([signal,support.retirementSignal]):support.retirementSignal,isCurrent:()=>support.isCurrent()&&current(),schedule:record.owner.schedule,workQuantum:record.owner.workQuantum});
  let heldSupport=support,readerCurrent=current,bodies={row,manifest:proof.manifest,result:proof.result};return freeze({get row(){return bodies?bodies.row:null;},get manifest(){return bodies?bodies.manifest:null;},get result(){return bodies?bodies.result:null;},counts,enumerationBounds:freeze({maxOwnStringKeys:counts.maxOwnStringKeys,maxOwnKeyUnits:counts.maxOwnKeyUnits,maxOwnSymbols:0}),retirementSignal:support.retirementSignal,isCurrent:()=>!!heldSupport&&heldSupport.isCurrent()&&readerCurrent(),release(){if(!heldSupport)return;bodies=null;readerCurrent=null;const held=heldSupport;heldSupport=null;held.release();}});}catch(error){support.release();throw error;}
 }});
}
// Explicit PRIVATE working-view authority: exact committed native-frozen
// membership from the actual owner, never canonical source qualification.
export function readOwnedPrivateWorkingRun(row,workspace,scope){
 const record=sources.get(workspace),proof=row&&typeof row==='object'?record?.nativeRuns?.get(row):null;
 if(!record||record.owner.scope.ledger!==scope?.ledger||record.owner.actorId!==scope?.actorId||record.owner.scope.sessionToken!==scope?.sessionToken||!privateWorkingRecordCurrent(record)||!proof)return null;
 const state=own(workspace,'state')?.value,rows=state&&own(state,proof.field)?.value,current=()=>arrayIsArray(rows)&&own(state,proof.field)?.value===rows&&own(rows,String(proof.index))?.value===row&&own(row,'manifest')?.value===proof.manifest&&own(row,'result')?.value===proof.result;
 if(!current())return null;
 return freeze({origin:'PRIVATE-WORKING-VIEW',field:proof.field,counts:proof.counts,async acquire({signal}={}){
  const support=await acquireOriginalRunPurpose(record,{signal},true);
  try{if(!support.isCurrent()||!current())throw abort();const counts=await refineRunConstructionCounts(row,proof.counts,{ledger:scope.ledger,signal:signal?AbortSignal.any([signal,support.retirementSignal]):support.retirementSignal,isCurrent:()=>support.isCurrent()&&current(),schedule:record.owner.schedule,workQuantum:record.owner.workQuantum});
   let heldSupport=support,readerCurrent=current,bodies={row,manifest:proof.manifest,result:proof.result};return freeze({origin:'PRIVATE-WORKING-VIEW',get row(){return bodies?bodies.row:null;},get manifest(){return bodies?bodies.manifest:null;},get result(){return bodies?bodies.result:null;},counts,retirementSignal:support.retirementSignal,isCurrent:()=>!!heldSupport&&heldSupport.isCurrent()&&readerCurrent(),release(){if(!heldSupport)return;bodies=null;readerCurrent=null;const held=heldSupport;heldSupport=null;held.release();}});
  }catch(error){support.release();throw error;}
 }});
}
// PRIVATE immutable row from the actual current, physically owned client body
// after only its native generation certificate retired. No ID matching, row
// registration or renewal of native/canonical source qualification occurs.
export function readOwnedPrivateCurrentRun(row,workspace,scope){
 const record=sources.get(workspace);let proof=row&&typeof row==='object'?record?.nativeRuns?.get(row):null;if(!record||record.owner.scope!==scope||!privateCurrentNavigationBody(record)||!proof)return null;let state=own(workspace,'state')?.value,rows=state&&own(state,proof.field)?.value;
 if(!arrayIsArray(rows)||own(rows,String(proof.index))?.value!==row||own(row,'manifest')?.value!==proof.manifest||own(row,'result')?.value!==proof.result)return null;
 const field=proof.field,index=proof.index,bounds=proof.counts,pointer=new WeakRef(row);row=null;workspace=null;proof=null;state=null;rows=null;
 const member=()=>{const value=pointer.deref(),body=record.workspace,list=body&&own(body,'state')?.value?.[field],entry=value&&record.nativeRuns?.get(value);return value&&arrayIsArray(list)&&own(list,String(index))?.value===value&&entry?.field===field&&entry.index===index&&own(value,'manifest')?.value===entry.manifest&&own(value,'result')?.value===entry.result?value:null;};
 return freeze({origin:'PRIVATE-CURRENT-WORKSPACE-RUN',sourceQualified:false,field,counts:bounds,async acquire({signal}={}){
  let support,ticket,pin,selected=null;
  try{support=await acquireOriginalRunPurpose(record,{signal},false,null,true);if(!support.isCurrent()||!member())throw abort();const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:8});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,signal?AbortSignal.any([signal,support.retirementSignal]):support.retirementSignal);if(!support.isCurrent()||!member())throw abort();
   selected=member();const counts=await refineRunConstructionCounts(selected,bounds,{ledger:scope.ledger,signal:signal?AbortSignal.any([signal,support.retirementSignal]):support.retirementSignal,isCurrent:()=>support?.isCurrent()===true&&!!member(),schedule:record.owner.schedule,workQuantum:record.owner.workQuantum});pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});
   let heldSupport=support,heldPin=pin,bodies={row:selected,manifest:own(selected,'manifest')?.value,result:own(selected,'result')?.value};selected=null;support=null;pin=null;
   return freeze({origin:'PRIVATE-CURRENT-WORKSPACE-RUN',sourceQualified:false,get row(){return bodies?.row??null;},get manifest(){return bodies?bodies.manifest:null;},get result(){return bodies?bodies.result:null;},counts,retirementSignal:heldSupport.retirementSignal,isCurrent:()=>!!bodies&&heldSupport.isCurrent()&&!!member(),release(){if(!bodies)return;bodies=null;const bodyHold=heldSupport,metadataHold=heldPin;heldSupport=null;heldPin=null;metadataHold.release();bodyHold.release();}});
  }finally{selected=null;pin?.release();support?.release();finish(ticket);}
 }});
}
export function readOwnedWorkspaceRunResult(manifest,result,workspace,scope){
 const record=sources.get(workspace),row=manifest&&typeof manifest==='object'?record?.nativeRunManifests?.get(manifest):null;
 if(!row||own(row,'manifest')?.value!==manifest||own(row,'result')?.value!==result)return null;
 return readOwnedWorkspaceRun(row,workspace,scope);
}
export function isWorkspacePublicationCandidate(workspace,cap){const context=contexts.get(cap),record=sources.get(workspace);return !!context&&!context.closed&&context.publishCurrent?.()!==false&&!!record&&((record.context===context&&context.current())||(context.reusedRecord===record&&recordCurrent(record)&&context.current()&&recordCurrent(record)));}

/** Exact working track occurrence from the actual native saved-workspace tree.
 * Clones, local projections, ACK graphs, and caller-owned metadata cannot enter.
 * Full native workspace counts conservatively bound this captured source alias. */
export function readOwnedWorkspaceTrack(track,workspace,scope){
 return readNativeWorkspaceTrack(track,workspace,scope,false);
}
// The original custom overview normalizes an object feature to one record and
// absent/scalar features to no records. This proof still names only an exact
// original native track; normalization allocation belongs to its funded producer.
export function readOwnedWorkspaceOverviewTrack(track,workspace,scope){
 return readNativeWorkspaceTrack(track,workspace,scope,true);
}
export function readOwnedWorkspaceOverviewTrackAt(workspace,index,scope){
 const record=sources.get(workspace),source=readOwnedWorkspacePublication(workspace,scope);if(!source||!Number.isSafeInteger(index)||index<0)return null;
 const state=own(workspace,'state')?.value,tracks=state&&own(state,'tracks')?.value;if(!arrayIsArray(tracks)||index>=tracks.length)return null;
 const occurrence=own(tracks,String(index));if(!occurrence||!Object.hasOwn(occurrence,'value'))return null;const track=occurrence.value,features=track==null?undefined:own(Object(track),'features')?.value;
 const current=()=>source&&own(tracks,String(index))?.value===track&&own(state,'tracks')?.value===tracks;
 const counts=freeze({frameBytes:record.shape.bytes,rows:record.shape.totalOwnKeys,versionEntries:0,intentUnits:0,constructionDepth:record.shape.maxDepth,constructionBytes:record.shape.bytes,normalizationKeys:typeof track==='string'?track.length:record.shape.maxOwnStringKeys});
 return freeze({counts,async acquire({signal}={}){const support=await source.acquire({signal});if(!support.isCurrent()||!current()){support.release();throw abort();}
  let heldSupport=support,readerCurrent=current,bodies={features,track,canonicalState:state};return freeze({get features(){return bodies?bodies.features:null;},get track(){return bodies?bodies.track:null;},get canonicalState(){return bodies?bodies.canonicalState:null;},counts,enumerationBounds:support.enumerationBounds,retirementSignal:support.retirementSignal,isCurrent:()=>!!heldSupport&&heldSupport.isCurrent()&&readerCurrent(),ownsConstructionField(key,value){if(!bodies)return false;const field=bodies.track==null?null:own(Object(bodies.track),key);return ['importDataset','vcfDataset','overflow'].includes(key)&&!!field&&Object.hasOwn(field,'value')&&field.value===value;},release(){if(!heldSupport)return;bodies=null;readerCurrent=null;const held=heldSupport;heldSupport=null;held.release();}});
 }});
}
// Only an already captured genuine original-purpose can lend its exact native
// gene member across a verified neutral head. No raw track or native-head proof
// is registered or resurrected by this PRIVATE construction path.
export function readOwnedTranscriptWorkspaceTrack(track,workspace,scope,purpose){
 const record=sources.get(workspace);
 if(!record||originalRunPurposeRecords.get(purpose)!==record||record.owner.scope.ledger!==scope?.ledger||record.owner.actorId!==scope?.actorId||record.owner.scope.sessionToken!==scope?.sessionToken||!purpose.isCurrent()||record.owner.current?.transcriptLineage!==record.transcriptLineage||record.owner.loadRef.current!==record.generation)return null;
 const source={acquire:options=>acquireOriginalRunPurpose(record,{...options,transcriptLineage:record.transcriptLineage},false,null,false,purpose)};
 return readNativeWorkspaceTrack(track,workspace,scope,false,source);
}
function readNativeWorkspaceTrack(track,workspace,scope,normalizeOverview,transcriptSource){
 const record=sources.get(workspace),source=transcriptSource??readOwnedWorkspacePublication(workspace,scope);
 if(!source||!apply(weakSetHas,record.nativeTracks,[track]))return null;
 const features=own(track,'features')?.value;if(!normalizeOverview&&!arrayIsArray(features))return null;
 const counts=freeze({frameBytes:record.shape.bytes,rows:record.shape.totalOwnKeys,versionEntries:0,intentUnits:0,constructionDepth:record.shape.maxDepth,constructionBytes:record.shape.bytes});
 return freeze({counts,async acquire({signal}={}){
  const support=await source.acquire({signal});
  if(!support.isCurrent()||!apply(weakSetHas,record.nativeTracks,[track])||own(track,'features')?.value!==features){support.release();throw abort();}
  let heldSupport=support,readerCurrent=()=>apply(weakSetHas,record.nativeTracks,[track])&&own(track,'features')?.value===features,owns=(key,value)=>{if(!['importDataset','vcfDataset','overflow'].includes(key)||!apply(weakSetHas,record.nativeTracks,[track]))return false;const field=own(track,key);return !!field&&Object.hasOwn(field,'value')&&field.value===value;},bodies={features,track,canonicalState:own(workspace,'state')?.value};
  return freeze({get features(){return bodies?bodies.features:null;},get track(){return bodies?bodies.track:null;},get canonicalState(){return bodies?bodies.canonicalState:null;},counts,enumerationBounds:support.enumerationBounds,retirementSignal:support.retirementSignal,isCurrent:()=>!!heldSupport&&heldSupport.isCurrent()&&readerCurrent(),ownsConstructionField(key,value){return !!owns&&owns(key,value);},release(){if(!heldSupport)return;bodies=null;readerCurrent=null;owns=null;const held=heldSupport;heldSupport=null;held.release();}});
 }});
}



