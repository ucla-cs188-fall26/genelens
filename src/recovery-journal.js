import {journalKey,enqueueRecovery,originalRecoveryRequest,updateRecovery,orderedRecovery,readRecoveryEntry,JOURNAL_LIMITS} from '../shared/recovery-journal.js';
import {isSyncPaused} from './sync-pause.js';
import {retryableRecoveryError} from '../shared/recovery-retry-controller.js';
const PREFIX='biolens.recovery.v1:';
const inFlight=new Map();
function storage(){if(typeof localStorage==='undefined')throw new Error('Local recovery storage is unavailable.');return localStorage;}
export function list(filter={}){
  const store=storage(),entries=[];
  for(let index=0;index<store.length;index++){const key=store.key(index);if(key?.startsWith(PREFIX)){const entry=readRecoveryEntry(store.getItem(key));if(PREFIX+entry.key!==key)throw new Error('Local recovery record key is inconsistent.');entries.push(entry);}}
  return orderedRecovery(entries,filter);
}
export function enqueue(request,{reuseOriginalRequest=false}={}){
  const current=list(),resolved=reuseOriginalRequest?originalRecoveryRequest(current,request):request;
  const entries=enqueueRecovery(current,resolved),entry=entries.find(item=>item.key===journalKey(request));
  storage().setItem(PREFIX+entry.key,JSON.stringify(entry));return entry;
}
export function remove(identity){storage().removeItem(PREFIX+journalKey(identity));}
export function archive(identity) {
  const key = journalKey(identity), raw = storage().getItem(PREFIX + key);
  if (raw === null) return;
  const entry = readRecoveryEntry(raw);
  if (!['conflict','rejected'].includes(entry.status)) throw new Error('Only a reviewed conflict or rejected operation can be archived.');
  // Write first: a quota failure must leave the blocking proposal intact.
  storage().setItem('biolens.recovery-archive.v1:' + key, JSON.stringify({ ...entry, archivedAt: Date.now() }));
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
  storage().setItem(key,JSON.stringify(entry));return entry;
}
async function drain({workspaceId,userId,send,shouldContinue=()=>true}){
  if(!workspaceId||!userId||typeof send!=='function')throw new Error('Recovery replay needs a user, workspace and send function.');
  let acknowledged=0;
  for(const entry of list({workspaceId,userId})){
    if(isSyncPaused({workspaceId,userId})||!shouldContinue())return {status:'paused',acknowledged};
    if(entry.status==='conflict')return {status:'conflict',acknowledged,entry};
    if(entry.status==='rejected')return {status:'pending',retryable:false,acknowledged,entry,error:entry.error};
    try{
      const response=await send(structuredClone(entry.request));
      if(response?.conflict||response?.status==='conflict'){
        const conflict=update(entry.request,{status:'conflict',error:response.error||'Document conflict',conflict:response.conflict||response});
        return {status:'conflict',acknowledged,entry:conflict};
      }
      // Resolving send means the server acknowledged this exact operation ID.
      remove(entry.request);acknowledged++;
    }catch(error){
      if(error.status===409||error.conflict){const conflict=update(entry.request,{status:'conflict',error:error.message,conflict:error.conflict||{reason:error.message}});return {status:'conflict',acknowledged,entry:conflict};}
      const retryable=retryableRecoveryError(error);
      const permanent=Number.isInteger(error.status)&&error.status>=400&&error.status<500&&!retryable;
      const retained=update(entry.request,{status:permanent?'rejected':'queued',error:error.message});
      return {status:'pending',acknowledged,error:error.message,retryable,entry:retained};
    }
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
