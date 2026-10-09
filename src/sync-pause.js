// Local document-delivery preference only. No document or scientific writes.
const PREFIX='biolens.sync-pause.v1:';
const EMPTY=Object.freeze({paused:false,persistence:'unavailable',error:null});
const PRESSURE=Object.freeze({paused:true,persistence:'unavailable',error:'Sync preference cache is full of memory-only choices. Sync remains paused for this owner; reload only after preserving local drafts.'});
function keyFor(identity){
 if(!identity)return null;
 const {userId,workspaceId}=identity;
 if(![userId,workspaceId].every(value=>typeof value==='string'&&value.length>0&&value.length<=128))throw new Error('Sync preference requires a valid actor and workspace.');
 return PREFIX+JSON.stringify([userId,workspaceId]);
}
function decoded(raw){
 if(raw===null)return false;
 const value=JSON.parse(raw);
 if(!value||value.schema!=='biolens-sync-pause/1'||typeof value.paused!=='boolean'||Object.keys(value).length!==2)throw new Error('Invalid sync preference');
 return value.paused;
}
export function createSyncPauseStore({storage=()=>globalThis.localStorage,eventTarget=globalThis.window,maxEntries=128}={}){
 if(!Number.isSafeInteger(maxEntries)||maxEntries<1)throw new Error('Invalid sync preference cache limit.');
 const entries=new Map(),listeners=new Set();let disposed=false,listening=false;
 const notify=()=>{for(const listener of [...listeners])try{listener();}catch{/* A subscriber cannot interrupt edit delivery controls. */}};
 const snapshot=(paused,persistence,error=null)=>Object.freeze({paused,persistence,error});
 function readEntry(key){
  try{const store=storage();if(!store||typeof store.getItem!=='function')throw new Error('Missing sync preference storage');const raw=store.getItem(key);return {value:snapshot(decoded(raw),'durable'),protected:false,missing:raw===null};}
  catch{return {value:snapshot(true,'unavailable','Sync preference could not be read. Sync is paused until you explicitly choose Pause or Resume.'),protected:true,missing:false};}
 }
 function listen(){if(!listening&&!disposed&&eventTarget?.addEventListener){eventTarget.addEventListener('storage',onStorage);listening=true;}}
 function entry(key){
  if(entries.has(key))return entries.get(key);
  if(entries.size>=maxEntries){const removable=[...entries].find(([,value])=>!value.protected);if(removable)entries.delete(removable[0]);else return null;}
  const value=readEntry(key);entries.set(key,value);listen();return value;
 }
 function onStorage(event){
  if(disposed||event.key!==null&&!entries.has(event.key))return;
  try{if(event.storageArea&&event.storageArea!==storage())return;}catch{/* Refresh below fails closed when storage access is denied. */}
  let changed=false;
  for(const [key,old] of entries){if(event.key!==null&&event.key!==key)continue;let next=readEntry(key);
   // Removal/clear is not an explicit Resume command. Preserve an established
   // stop even if another tab deletes storage; only a valid stored false (or a
   // local explicit Resume) may supersede it. Valid same-owner writes win over
   // a local memory-only choice, enabling deliberate cross-tab Resume.
   if(old.value.paused&&next.missing)next={value:snapshot(true,'memory-only','Stored sync preference was removed. Sync remains paused in memory until an explicit choice; reload durability is unavailable.'),protected:true,missing:true};
   if(old.value.paused!==next.value.paused||old.value.persistence!==next.value.persistence||old.value.error!==next.value.error){entries.set(key,next);changed=true;}
  }
  if(changed)notify();
 }
 function state(identity){const key=keyFor(identity);if(!key)return EMPTY;if(disposed)return PRESSURE;return entry(key)?.value||PRESSURE;}
 function set(identity,paused){
  if(typeof paused!=='boolean')throw new Error('Sync pause must be boolean.');
  const key=keyFor(identity);if(!key)throw new Error('Sync preference owner is required.');
  if(disposed)throw new Error('Sync preference store is disposed.');
  const current=entry(key);if(!current){notify();return PRESSURE;}
  let next;
  try{const store=storage();store.setItem(key,JSON.stringify({schema:'biolens-sync-pause/1',paused}));next={value:snapshot(paused,'durable'),protected:false};}
  catch{next={value:snapshot(paused,'memory-only','Sync preference is memory-only because local storage failed. It may not survive reload.'),protected:true};}
  entries.set(key,next);notify();return next.value;
 }
 return {syncPauseState:state,isSyncPaused:identity=>state(identity).paused,setSyncPaused:set,
  subscribeSyncPause(listener){if(typeof listener!=='function')throw new Error('Subscriber must be a function.');listeners.add(listener);listen();return()=>listeners.delete(listener);},
  dispose(){disposed=true;if(listening)eventTarget.removeEventListener('storage',onStorage);listening=false;listeners.clear();entries.clear();},
  diagnostics:()=>Object.freeze({entries:entries.size,limit:maxEntries,protectedEntries:[...entries.values()].filter(value=>value.protected).length,subscribers:listeners.size})};
}
const store=createSyncPauseStore();
export const syncPauseState=store.syncPauseState;
export const setSyncPaused=store.setSyncPaused;
export const subscribeSyncPause=store.subscribeSyncPause;
export const isSyncPaused=store.isSyncPaused;
