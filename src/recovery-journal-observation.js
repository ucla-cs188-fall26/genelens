// Presentation invalidation only. No journal contents, dispatch or authority.
const listeners=new Map(),pending=new Set();let snapshot=Object.freeze({}),archiveSnapshot=Object.freeze({}),scheduled=false,removeStorageListener=null;
const key=identity=>typeof identity?.userId==='string'&&!!identity.userId&&typeof identity?.workspaceId==='string'&&!!identity.workspaceId?JSON.stringify([identity.userId,identity.workspaceId]):null;
export const recoveryJournalSnapshot=()=>snapshot;
export const recoveryArchiveSnapshot=()=>archiveSnapshot;
export function publishRecoveryJournalChange(identity,{archive=false}={}){
 const owner=key(identity);if(!owner)return;if(archive)archiveSnapshot=Object.freeze({});else snapshot=Object.freeze({});if(!listeners.has(owner))return;pending.add(owner);
 if(scheduled)return;scheduled=true;
 queueMicrotask(()=>{scheduled=false;const scopes=[...pending];pending.clear();for(const scope of scopes)for(const listener of [...listeners.get(scope)||[]])if(listeners.get(scope)?.has(listener))listener();});
}
function storageChanged(event){
 if(event.key===null){for(const owner of listeners.keys()){const [userId,workspaceId]=JSON.parse(owner);publishRecoveryJournalChange({userId,workspaceId});publishRecoveryJournalChange({userId,workspaceId},{archive:true});}return;}
 const prefix=['biolens.recovery.v1:','biolens.recovery-archive.v1:'].find(value=>event.key?.startsWith(value));if(!prefix)return;
 try{const [actor,workspace]=event.key.slice(prefix.length).split(':');publishRecoveryJournalChange({userId:decodeURIComponent(actor),workspaceId:decodeURIComponent(workspace)},{archive:prefix==='biolens.recovery-archive.v1:'});}catch{/* A malformed key grants no identity or data access. */}
}
export function subscribeRecoveryJournal(identity,listener){
 const owner=key(identity);if(!owner)return()=>{};
 if(!listeners.has(owner))listeners.set(owner,new Set());listeners.get(owner).add(listener);
 if(!removeStorageListener&&typeof window!=='undefined'){window.addEventListener('storage',storageChanged);removeStorageListener=()=>window.removeEventListener('storage',storageChanged);}
 return()=>{listeners.get(owner)?.delete(listener);if(!listeners.get(owner)?.size)listeners.delete(owner);if(!listeners.size&&removeStorageListener){removeStorageListener();removeStorageListener=null;}};
}
