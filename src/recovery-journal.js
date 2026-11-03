import {journalKey,enqueueRecovery,originalRecoveryRequest,updateRecovery,orderedRecovery,readRecoveryEntry,JOURNAL_LIMITS} from '../shared/recovery-journal.js';
import {isSyncPaused} from './sync-pause.js';
import {retryableRecoveryError} from '../shared/recovery-retry-controller.js';
import {canonicalInput} from '../shared/analysis-run.js';
import {inspectUndoPrerequisites} from './retained-undo-target.js';
import {dispatchRecoveryOperation} from './recovery-operation-dispatch.js';
import {publishRecoveryJournalChange} from './recovery-journal-observation.js';
const PREFIX='biolens.recovery.v1:';
const inFlight=new Map();
function storage(){let store;try{store=localStorage;}catch{throw new Error('Local recovery storage is unavailable.');}if(!store)throw new Error('Local recovery storage is unavailable.');return store;}
export function list(filter={}){
  const store=storage(),entries=[];
  const scoped=typeof filter.userId==='string'&&!!filter.userId&&typeof filter.workspaceId==='string'&&!!filter.workspaceId?PREFIX+[filter.userId,filter.workspaceId].map(encodeURIComponent).join(':')+':':PREFIX;
  for(let index=0;index<store.length;index++){const key=store.key(index);if(key?.startsWith(scoped)){const entry=readRecoveryEntry(store.getItem(key));if(PREFIX+entry.key!==key)throw new Error('Local recovery record key is inconsistent.');entries.push(entry);}}
  return orderedRecovery(entries,filter);
}
export function enqueue(request,{reuseOriginalRequest=false}={}){
  const current=list(),resolved=reuseOriginalRequest?originalRecoveryRequest(current,request):request;
  const entries=enqueueRecovery(current,resolved),entry=entries.find(item=>item.key===journalKey(request));
  storage().setItem(PREFIX+entry.key,JSON.stringify(entry));publishRecoveryJournalChange(entry.request);return entry;
}
export function remove(identity){storage().removeItem(PREFIX+journalKey(identity));publishRecoveryJournalChange(identity);}
export function admitDirectRequest(request,{workspace}={}){
  if(request.type==='undo'||request.type==='redo')return {status:'waiting-intent',reason:'Undo requires its explicit retained-intent dispatcher.'};
  const entries=list({workspaceId:request.workspaceId,userId:request.userId});
  const reservation=entries.find(entry=>entry.request.type==='undo'||entry.request.type==='redo');
  if(!reservation)return {status:'ready'};
  const original=entries.find(entry=>entry.request.id===request.id);
  if(original&&entries.indexOf(original)<entries.indexOf(reservation))return {status:'ready'};
  if(reservation.status!=='queued')return {status:'waiting-intent',reason:'The earlier undo request requires recovery review.'};
  const intent=reservation.request.payload;
  if(intent.display.target?.operations?.length){
    const proof=inspectUndoPrerequisites(intent.display.target,workspace,request.userId),operation=proof.nextOperation;
    if(proof.status==='ready'&&request.type==='edit'&&operation?.id===request.id&&canonicalInput(operation.payload)===canonicalInput(request.payload))return {status:'ready'};
    return {status:'waiting-intent',reason:proof.reason||'Input is retained until the exact preceding captured prerequisite is acknowledged.'};
  }
  if(request.type==='edit'&&intent.targetOperationIds.includes(request.id)&&(request.payload.transactionId??null)===(intent.transactionId??null))return {status:'ready'};
  return {status:'waiting-intent',reason:'Input is retained behind the earlier undo request until its original target is reconciled.'};
}
export function archive(identity) {
  const key = journalKey(identity), raw = storage().getItem(PREFIX + key);
  if (raw === null) return;
  const entry = readRecoveryEntry(raw);
  if (!['conflict','rejected'].includes(entry.status)) throw new Error('Only a reviewed conflict or rejected operation can be archived.');
  // Write first: a quota failure must leave the blocking proposal intact.
  storage().setItem('biolens.recovery-archive.v1:' + key, JSON.stringify({ ...entry, archivedAt: Date.now() }));
  publishRecoveryJournalChange(entry.request,{archive:true});
  remove(identity);
}
export function acknowledgeResolutions(workspace, userId) {
  if (!workspace?.id || !userId) return 0;
  const resolved = new Set((workspace.conflicts || []).filter(item => item.status === 'resolved' && item.actor === userId).map(item => item.operationId));
  let removed = 0;
  for (const entry of list({ workspaceId: workspace.id, userId })) {
    if (entry.status === 'conflict' && resolved.has(entry.request.id)) { remove(entry.request); removed++; }
  }
  return removed;
}
export function update(identity,change){
  const key=PREFIX+journalKey(identity),raw=storage().getItem(key);if(raw===null)throw new Error('Recovery operation is unavailable.');
  const entry=updateRecovery(readRecoveryEntry(raw),change),updated=list().map(item=>item.key===entry.key?entry:item);
  if(new TextEncoder().encode(JSON.stringify(updated)).length>JOURNAL_LIMITS.bytes)throw new Error('Local recovery storage is full; the pending operation is preserved.');
  storage().setItem(key,JSON.stringify(entry));publishRecoveryJournalChange(entry.request);return entry;
}
async function drain({workspaceId,userId,send,shouldContinue=()=>true,dispatchers={},releaseResponse}){
  if(!workspaceId||!userId||typeof send!=='function')throw new Error('Recovery replay needs a user, workspace and send function.');
  let acknowledged=0;
  const capturedKeys=new Set(list({workspaceId,userId}).map(entry=>entry.key));
  while(true){
    const entries=list({workspaceId,userId}).filter(entry=>capturedKeys.has(entry.key));
    if(!entries.length)break;
    let entry=entries[0],dispatch=send,intent=entry.request.type==='undo'||entry.request.type==='redo';
    if(isSyncPaused({workspaceId,userId})||!shouldContinue())return {status:'paused',acknowledged};
    if(entry.status==='conflict')return {status:'conflict',acknowledged,entry};
    if(entry.status==='rejected')return {status:'pending',retryable:false,acknowledged,entry,error:entry.error};
    if(intent){
      const reservation=entry,request=entry.request,handler=dispatchers[request.type];
      // Only the captured target operations may cross this reserved position.
      // Other intents and independent edits remain in chronological order.
      let targets=request.payload.targetOperationIds,provenOperation=null;
      if(request.payload.display.target?.operations?.length){
        if(typeof handler?.admitDependency!=='function')return {status:'waiting-intent',acknowledged,entry:reservation,reason:'Original captured prerequisites require an explicit dispatcher.'};
        const admission=await handler.admitDependency(structuredClone(request));
        if(isSyncPaused({workspaceId,userId})||!shouldContinue())return {status:'paused',acknowledged};
        if(admission?.status!=='ready')return {status:'waiting-intent',acknowledged,entry:reservation,reason:admission?.reason||'Original captured prerequisite proof is unavailable.'};
        provenOperation=admission.operation;targets=provenOperation?[provenOperation.id]:[];
        if(provenOperation&&!entries.some(item=>item.request.id===provenOperation.id))return {status:'waiting-intent',acknowledged,entry:reservation,reason:'The preceding original captured operation has not reached its recovery journal entry.'};
      }
      const dependency=targets.map(id=>entries.find(item=>item.request.id===id)).find(Boolean);
      if(dependency){
        if(dependency.request.type!=='edit'||(provenOperation?canonicalInput(dependency.request.payload)!==canonicalInput(provenOperation.payload):(dependency.request.payload.transactionId??null)!==(request.payload.transactionId??null)))return {status:'waiting-intent',acknowledged,entry:reservation,reason:'Original target typing group requires recovery.'};
        entry=dependency;intent=false;
      }else{
        if(typeof handler?.admit!=='function'||typeof handler?.dispatch!=='function')return {status:'waiting-intent',acknowledged,entry:reservation,reason:'An explicit undo dispatcher and admission are required.'};
        const admission=await handler.admit(structuredClone(request));
        if(isSyncPaused({workspaceId,userId})||!shouldContinue())return {status:'paused',acknowledged};
        if(admission?.status!=='ready')return {status:'waiting-intent',acknowledged,entry:reservation,reason:admission?.reason||'Original target acknowledgment is still missing.'};
        dispatch=handler.dispatch;
      }
    }
    if(entry.status==='conflict')return {status:'conflict',acknowledged,entry};
    if(entry.status==='rejected')return {status:'pending',retryable:false,acknowledged,entry,error:entry.error};
    let response,errorResponse;
    try{
      response=await dispatchRecoveryOperation(entry.request,()=>dispatch(structuredClone(entry.request)));
      if(response?.conflict||response?.status==='conflict'){
        const conflict=update(entry.request,{status:'conflict',error:response.error||'Document conflict',conflict:response.conflict||response});
        return {status:'conflict',acknowledged,entry:conflict};
      }
      if(intent||entries[0]!==entry){
        if(response?.event?.id!==entry.request.id||response.event.userId!==userId)throw Error('Original operation acknowledgment identity is unconfirmed.');
      }
      // Resolving ordinary send retains its established transport contract;
      // intent/dependency dispatch additionally verifies its exact ACK identity.
      remove(entry.request);acknowledged++;
    }catch(error){
      errorResponse=error;
      if(error.status===409||error.conflict){const conflict=update(entry.request,{status:'conflict',error:error.message,conflict:error.conflict||{reason:error.message}});return {status:'conflict',acknowledged,entry:conflict};}
      const retryable=retryableRecoveryError(error);
      const permanent=Number.isInteger(error.status)&&error.status>=400&&error.status<500&&!retryable;
      const retained=update(entry.request,{status:permanent?'rejected':'queued',error:error.message});
      return {status:'pending',acknowledged,error:error.message,retryable,entry:retained};
    }finally{for(const value of response===errorResponse?[response]:[response,errorResponse])if(value!==undefined)try{releaseResponse?.(value);}catch{/* Cleanup cannot rewrite the original receipt/status. */}response=null;errorResponse=null;}
  }
  // A caller can join this drain after its entry snapshot was captured. Do not
  // report full recovery when a newer operation is still awaiting delivery.
  const remaining=list({workspaceId,userId});
  if(remaining.length)return remaining[0].status==='conflict'
    ?{status:'conflict',acknowledged,entry:remaining[0]}
    :{status:'pending',acknowledged,retryable:remaining[0].status!=='rejected',entry:remaining[0]};
  return {status:'saved',acknowledged};
}
export function replay(options){
  const key=JSON.stringify([options.userId,options.workspaceId]);
  if(inFlight.has(key))return inFlight.get(key);
  const job=(globalThis.navigator?.locks?globalThis.navigator.locks.request('biolens-recovery:'+key,()=>drain(options)):drain(options)).finally(()=>inFlight.delete(key));
  inFlight.set(key,job);return job;
}
