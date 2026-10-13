const persisted=new Set(['kind','input','config','sequence','partners','accession','name','type','seed','protein','email','sequenceLinked','accessionLinked','functionText','temperature','pretrainedMode','pretrainedPrompt','pretrainedMessages','ancestrySample','ancestryPanel']);
const emptyStatus=Object.freeze({state:'ready',message:'Tool drafts are retained on this device; scientific runs use the durable server ledger.'});
const weight=value=>{try{return new TextEncoder().encode(JSON.stringify(value)??'').length;}catch{return 262145;}};
/** Bounds dormant recoverable entries; active subscribers and unsaved drafts are
 * protected exceptions. A late setter resolves the current entry by owner key. */
export function createWorkspaceFieldStore({storage=()=>globalThis.localStorage,maxEntries=512,maxBytes=8_000_000,now=()=>Date.now()}={}){
  const fields=new Map(),statuses=new Map(),statusListeners=new Map();let pressure=false,serial=0;
  const keyFor=(workspaceId,panel,field)=>JSON.stringify([workspaceId||'unscoped',panel,field]);
  function status(id){return statuses.get(id)||emptyStatus;}
  function refreshStatus(id){
    const entries=[...fields.values()].filter(entry=>entry.workspaceId===id),error=entries.find(entry=>entry.storageError);
    // A queued notification may outlive eviction of its originating workspace.
    if(!entries.length&&!statusListeners.get(id)?.size){statuses.delete(id);return;}
    const state=error?'memory-only':pressure?'memory-pressure':entries.some(entry=>entry.saved)?'saved':'ready';
    let message=error?'Tool draft is in memory only: '+error.storageError:state==='saved'?'Tool draft saved locally on this device (not shared with collaborators).':emptyStatus.message;
    if(pressure)message+=' Recovery cache exceeds its target because active work or unsaved drafts are protected. Export unsaved drafts before closing; this is not an absolute memory guarantee.';
    const previous=status(id);if(previous.state===state&&previous.message===message)return;
    // React subscriptions may detach and reattach synchronously during delivery.
    // Iterating the live Set would revisit reattached listeners indefinitely.
    statuses.set(id,{state,message});[...(statusListeners.get(id)||[])].forEach(fn=>fn());
  }
  function active(entry){return (entry.field==='busy'||entry.field==='pretrainedBusy')&&entry.value===true||['cancellingJob','cancellingModel'].includes(entry.field)&&!!entry.value||entry.panel==='submissions'&&entry.value!=null;}
  function sweep(exempt=null){
    const groups=new Set([...fields.values()].filter(active).map(entry=>entry.group));
    let bytes=[...fields.values()].reduce((sum,entry)=>sum+entry.bytes,0);
    const candidates=[...fields.values()].filter(entry=>entry!==exempt&&!entry.listeners.size&&!entry.storageError&&!groups.has(entry.group)).sort((a,b)=>a.touched-b.touched);
    for(const entry of candidates){if(fields.size<=maxEntries&&bytes<=maxBytes)break;fields.delete(entry.key);bytes-=entry.bytes;}
    const nextPressure=fields.size>maxEntries||bytes>maxBytes,retained=new Set([...fields.values()].map(entry=>entry.workspaceId));
    for(const id of statuses.keys())if(!retained.has(id)&&!statusListeners.get(id)?.size)statuses.delete(id);
    if(nextPressure!==pressure){pressure=nextPressure;for(const id of new Set([...retained,...statusListeners.keys()]))queueMicrotask(()=>refreshStatus(id));}
  }
  function acquire(workspaceId,panel,field,initial){
    const key=keyFor(workspaceId,panel,field);let entry=fields.get(key);
    if(entry){entry.touched=++serial;return entry;}
    entry={key,workspaceId,panel,field,group:JSON.stringify([workspaceId,panel]),value:typeof initial==='function'?initial():initial,listeners:new Set(),storageKey:'biolens:tool-draft:v1:'+key,persist:!panel.includes(':replay')&&(panel==='submissions'||persisted.has(field)||field.startsWith('ownership:')),touched:++serial,saved:false,storageError:null};
    if(entry.persist)try{const text=storage().getItem(entry.storageKey);if(text){const saved=JSON.parse(text);if(saved.version===1&&typeof saved.value===typeof entry.value){entry.value=saved.value;entry.saved=true;}}}catch(error){entry.storageError=error.message;}
    entry.bytes=weight(entry.value);fields.set(key,entry);sweep(entry);
    if(entry.storageError||pressure)queueMicrotask(()=>refreshStatus(workspaceId));
    return entry;
  }
  function canonical(entry){return fields.get(entry.key)||acquire(entry.workspaceId,entry.panel,entry.field,entry.value);}
  function persist(entry){
    if(!entry.persist)return;
    try{const text=JSON.stringify({version:1,value:entry.value,updatedAt:now()});if(text.length>262144)throw new Error('This draft exceeds the 256 KB local field limit. Export it before closing the browser.');storage().setItem(entry.storageKey,text);entry.storageError=null;entry.saved=true;}
    catch(error){entry.storageError=error.message;}
    refreshStatus(entry.workspaceId);
  }
  return {
    acquire,value:entry=>canonical(entry).value,
    set(entry,next){entry=canonical(entry);entry.value=typeof next==='function'?next(entry.value):next;entry.bytes=weight(entry.value);entry.touched=++serial;persist(entry);[...entry.listeners].forEach(fn=>fn());sweep(entry);},
    subscribe(entry,listener){entry=canonical(entry);entry.listeners.add(listener);return()=>{entry.listeners.delete(listener);sweep();};},
    status,
    subscribeStatus(id,listener){if(!statusListeners.has(id))statusListeners.set(id,new Set());const listeners=statusListeners.get(id);listeners.add(listener);return()=>{listeners.delete(listener);if(!listeners.size)statusListeners.delete(id);sweep();};},
    sweep,
    diagnostics:()=>({entries:fields.size,bytes:[...fields.values()].reduce((sum,entry)=>sum+entry.bytes,0),statuses:statuses.size,statusListenerGroups:statusListeners.size,statusListeners:[...statusListeners.values()].reduce((sum,listeners)=>sum+listeners.size,0),listeners:[...fields.values()].reduce((sum,entry)=>sum+entry.listeners.size,0),maxEntries,maxBytes,pressure}),
  };
}
