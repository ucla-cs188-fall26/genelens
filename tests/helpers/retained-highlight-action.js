import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as recoveryJournal from '../../src/recovery-journal.js';
import {retryableRecoveryError} from '../../shared/recovery-retry-controller.js';
import {createPendingActionIdentities} from '../../shared/pending-action-identities.js';
import {applyAction} from '../../shared/model.js';
import {createNeverIssuedFailure,markOperationJournalAttempt,markOperationDispatch} from '../../shared/never-issued-operation.js';
import {inspectionSelectionContext} from '../../shared/selection-source-context.js';
import {dispatchRecoveryOperation} from '../../src/recovery-operation-dispatch.js';
const source=await readFile(new URL('../../src/workspace-transport.js',import.meta.url),'utf8'),start=source.indexOf('  function action('),end=source.indexOf('  return {accept,action};',start);assert.ok(start>=0&&end>start);const body=source.slice(start,end);
export async function withRecoveryStorage(run){
 const previous=globalThis.localStorage,values=new Map();globalThis.localStorage={get length(){return values.size;},key:index=>[...values.keys()][index]??null,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
 try{return await run();}finally{if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
}
export function retainedHighlightAction({env,requests,workRef,statusIdentity,loadGeneration,navigationPreviewRef}){
 const workspaceId=workRef.current.id;
 Object.assign(workRef.current,{owner:'u',members:['u'],roles:{u:'owner'},revision:0,events:[]});
 const server=structuredClone(workRef.current),sent=[];
 const accept=value=>{workRef.current=value;};
 const receive=request=>{sent.push(structuredClone(request));let event=server.events.find(event=>event.id===request.id);if(!event){event={id:request.id,type:request.type,payload:structuredClone(request.payload),revision:server.revision+1,userId:'u'};server.state=applyAction(server.state,event);server.events.push(event);server.revision=event.revision;}return {event,revision:event.revision,workspace:structuredClone(server)};};
 const bindings={publicationOwner:null,user:{id:'u'},historyIndex:null,browsingReference:false,workRef,statusIdentity,loadGeneration,navigationPreviewRef,gestureSamples:{current:[]},viewTimer:{current:null},viewRef:{current:workRef.current.state.view},viewDirty:{current:false},queue:{current:Promise.resolve()},submittedActions:{current:createPendingActionIdentities()},recoveryRetry:{current:null},recoveryJournal,retryableRecoveryError,createNeverIssuedFailure,markOperationJournalAttempt,markOperationDispatch,isSyncPaused:()=>false,applyAction,recordDiagnosticTrigger(){},setPendingActions(){},setRecoveryCount(){},setModal(){},fail(){},accept,
  api:async(_url,request)=>{requests.push({type:request.type,payload:structuredClone(request.payload),id:request.id});receive(request);throw Error('Response lost after server commit');}};
 bindings.inspectionSelectionContext=inspectionSelectionContext;
 bindings.dispatchRecoveryOperation=dispatchRecoveryOperation;
 const action=Function(...Object.keys(bindings),body+'\nreturn action;')(...Object.values(bindings));
 return {action,server,sent,journal:()=>recoveryJournal.list({workspaceId,userId:'u'}),async recover(){const result=await recoveryJournal.replay({workspaceId,userId:'u',send:async request=>{const response=receive(request);accept(response.workspace);return response;}});return result;}};
}
