/** Presentation counters only. Scientific operations and their journal stay in App. */
export function createActionStatus(currentIdentity=()=>null) {
  let snapshot=Object.freeze({pending:0,recovery:0,recoveryIdentity:null});
  const listeners=new Set();
  function set(field,value) {
    const next=typeof value==='function'?value(snapshot[field]):value;
    if(!Number.isSafeInteger(next)||next<0)throw new RangeError('Action status must be a nonnegative integer.');
    if(next===snapshot[field])return;
    snapshot=Object.freeze({...snapshot,[field]:next});
    for(const listener of [...listeners])listener();
  }
  return Object.freeze({
    getSnapshot:()=>snapshot,
    subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);},
    setPending:value=>set('pending',value),
    setRecovery(value,identity) {
      // A completed request for an old workspace/user cannot replace the
      // current workspace's inventory. Pending remains the global queue count.
      if(!sameStatusIdentity(identity,currentIdentity()))return;
      const next=typeof value==='function'?value(recoveryFor(snapshot,identity)):value;
      if(!Number.isSafeInteger(next)||next<0)throw new RangeError('Action status must be a nonnegative integer.');
      if(next===snapshot.recovery&&sameStatusIdentity(identity,snapshot.recoveryIdentity))return;
      snapshot=Object.freeze({...snapshot,recovery:next,recoveryIdentity:identity?Object.freeze({...identity}):null});
      for(const listener of [...listeners])listener();
    },
  });
}

function sameStatusIdentity(a,b){return (a?.workspaceId??null)===(b?.workspaceId??null)&&(a?.userId??null)===(b?.userId??null);}
export function recoveryFor(snapshot,identity){return sameStatusIdentity(snapshot.recoveryIdentity,identity)?snapshot.recovery:0;}

export function actionStatusText(snapshot,{busy,viewDirty,online,networkOnline=true,footer=false,identity,draftPending=false}) {
  const {pending}=snapshot,recovery=recoveryFor(snapshot,identity);
  if(busy||pending||viewDirty)return busy||'Syncing changes…';
  if(recovery)return `${networkOnline?'Sync pending':'Offline'} · ${recovery} local operation(s)`;
  if(draftPending)return `${networkOnline?'Sync pending':'Offline'} · unsynced local DNA`;
  if(online)return 'Live · all changes saved';
  return footer?'Collaboration reconnecting':'Reconnecting collaboration…';
}
