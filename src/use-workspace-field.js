import { useCallback, useSyncExternalStore } from 'react';

// User-authored tool drafts are private local-device recovery data. Executing
// flags and results are not restored from disk: server ledgers own run truth.
const fields = new Map();
const statuses=new Map(),statusListeners=new Map();
const emptyStatus=Object.freeze({state:'ready',message:'Tool drafts are retained on this device; scientific runs use the durable server ledger.'});
const persisted=new Set(['kind','input','config','sequence','partners','accession','name','type','seed','protein','email','sequenceLinked','accessionLinked','functionText','temperature','pretrainedMode','pretrainedPrompt','pretrainedMessages']);
function publishStatus(workspaceId,state,message){
  const old=statuses.get(workspaceId);if(old?.state===state&&old?.message===message)return;
  statuses.set(workspaceId,{state,message});statusListeners.get(workspaceId)?.forEach(fn=>fn());
}
function persistEntry(entry){
  if(!entry.persist)return;
  try{
    const text=JSON.stringify({version:1,value:entry.value,updatedAt:Date.now()});
    if(text.length>262144)throw new Error('This draft exceeds the 256 KB local field limit. Export it before closing the browser.');
    localStorage.setItem(entry.storageKey,text);
    entry.storageError=null;
    if(![...fields.values()].some(item=>item.workspaceId===entry.workspaceId&&item.storageError))publishStatus(entry.workspaceId,'saved','Tool draft saved locally on this device (not shared with collaborators).');
  }catch(error){entry.storageError=error.message;publishStatus(entry.workspaceId,'memory-only','Tool draft is in memory only: '+error.message);}
}
export function useWorkspaceField(workspaceId, panel, field, initial) {
  const key = JSON.stringify([workspaceId || 'unscoped', panel, field]);
  if (!fields.has(key)) {
    const entry={value:typeof initial === 'function' ? initial() : initial,listeners:new Set(),workspaceId,storageKey:'biolens:tool-draft:v1:'+key,persist:!panel.includes(':replay')&&(panel==='submissions'||persisted.has(field)||field.startsWith('ownership:'))};
    if(entry.persist){try{
      const text=localStorage.getItem(entry.storageKey);
      if(text){const saved=JSON.parse(text);if(saved.version===1&&typeof saved.value===typeof entry.value)entry.value=saved.value;}
    }catch(error){entry.storageError=error.message;queueMicrotask(()=>publishStatus(workspaceId,'memory-only','Local tool recovery unavailable: '+error.message));}}
    fields.set(key,entry);
  }
  const entry = fields.get(key);
  const value = useSyncExternalStore(useCallback(fn => { entry.listeners.add(fn); return () => entry.listeners.delete(fn); }, [entry]), () => entry.value);
  const set = useCallback(next => {
    entry.value = typeof next === 'function' ? next(entry.value) : next;
    persistEntry(entry);
    entry.listeners.forEach(fn => fn());
  }, [entry]);
  return [value, set];
}
export function useToolDraftStatus(workspaceId){
  return useSyncExternalStore(useCallback(fn=>{if(!statusListeners.has(workspaceId))statusListeners.set(workspaceId,new Set());statusListeners.get(workspaceId).add(fn);return()=>statusListeners.get(workspaceId)?.delete(fn);},[workspaceId]),()=>statuses.get(workspaceId)||emptyStatus);
}
