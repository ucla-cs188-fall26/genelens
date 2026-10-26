// App-lived original-attempt references, not a request journal or authority grant.
// Reopening presentation never proves an issued operation did not reach server.
export function createConflictResolutionAttempts(){
 const entries=new Map(),tokens=new WeakMap(),listeners=new Set();let serial=0;
 const key=({workspaceId,actor,conflict})=>JSON.stringify([workspaceId,actor,conflict?.id]);
 const fields=record=>[record?.id,record?.operationId,record?.parentRevision,record?.actor,record?.payload?.start,record?.payload?.end,record?.payload?.sequence];
 const notify=()=>{serial++;for(const listener of [...listeners])try{listener();}catch{}};
 const same=(a,b)=>a.length===b.length&&a.every((value,index)=>Object.is(value,b[index]));
 function read(subject){const entry=entries.get(key(subject));return entry?entry.snapshot:null;}
 function begin(input,{silent=false}={}){
  const id=key(input);if(entries.has(id)||typeof input.workspaceId!=='string'||typeof input.actor!=='string'||typeof input.conflict?.id!=='string')return null;
  const token=Object.freeze({}),entry={key:id,workspaceId:input.workspaceId,actor:input.actor,fields:fields(input.conflict),revision:input.revision,resolution:input.resolution,payload:Object.freeze({start:input.payload.start,end:input.payload.end,sequence:input.payload.sequence}),phase:'pending',snapshot:Object.freeze({phase:'pending'})};
  entries.set(id,entry);tokens.set(token,entry);if(!silent)notify();return token;
 }
 function settle(token){const entry=tokens.get(token);if(!entry||entries.get(entry.key)!==entry||entry.phase!=='pending')return false;entry.phase='unconfirmed';entry.snapshot=Object.freeze({phase:'unconfirmed'});notify();return true;}
 function reconcile(subject,work){
  const entry=entries.get(key(subject));if(!entry||entry.phase==='confirmed'||work?.id!==entry.workspaceId||!Number.isSafeInteger(work.revision)||work.revision<entry.revision||!Array.isArray(work.conflicts)||!Array.isArray(work.events))return false;
  const matches=work.conflicts.filter(item=>item.id===subject.conflict?.id);if(matches.length!==1)return false;const conflict=matches[0],receipt=conflict.resolutionReceipt,applied=entry.resolution==='apply-reviewed';
  if(conflict.status!=='resolved'||!same(fields(conflict),entry.fields)||conflict.resolution!==entry.resolution||conflict.resolvedBy!==entry.actor||receipt?.schema!==1||receipt.actor!==entry.actor||receipt.requestRevision!==entry.revision||receipt.resolution!==entry.resolution)return false;
  const event=id=>{const found=work.events.filter(item=>item?.id===id);return found.length===1?found[0]:null;},resolution=event(receipt.resolutionEventId),edit=applied?event(receipt.editEventId):null;
  if(!resolution||resolution.type!=='conflictResolution'||resolution.userId!==entry.actor||resolution.revision!==entry.revision+(applied?2:1)||work.events[resolution.revision-1]!==resolution||resolution.payload?.id!==conflict.id||resolution.payload?.resolution!==entry.resolution||resolution.payload?.parentRevision!==entry.fields[2]||work.revision<resolution.revision)return false;
  if(applied?(!edit||edit.type!=='edit'||edit.userId!==entry.actor||edit.revision!==entry.revision+1||work.events[edit.revision-1]!==edit||edit.payload?.conflictId!==conflict.id||edit.payload?.start!==entry.payload.start||edit.payload?.end!==entry.payload.end||edit.payload?.sequence!==entry.payload.sequence):receipt.editEventId!==null)return false;
  entry.phase='confirmed';entry.snapshot=Object.freeze({phase:'confirmed'});entry.fields=null;entry.payload=null;notify();return true;
 }
 return Object.freeze({begin,settle,read,reconcile,releaseConfirmed(subject){const id=key(subject),entry=entries.get(id);if(entry?.phase!=='confirmed')return false;entries.delete(id);notify();return true;},owns(token,subject){const entry=tokens.get(token);return !!entry&&entries.get(entry.key)===entry&&entry.phase==='pending'&&entry.workspaceId===subject.workspaceId&&entry.actor===subject.actor&&entry.revision===subject.revision&&same(fields(subject.conflict),entry.fields);},abandon(token){const entry=tokens.get(token);if(!entry||entries.get(entry.key)!==entry||entry.phase!=='pending')return false;entries.delete(entry.key);tokens.delete(token);notify();return true;},publish:notify,subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);},getSnapshot:()=>serial});
}
