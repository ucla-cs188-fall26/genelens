import {useCallback,useEffect,useSyncExternalStore,useMemo} from 'react';
import {workspaceFieldStore as store} from './workspace-field-owner.js';
import {acquireToolField,writeToolFields} from '../shared/tool-field-scope.js';
// Construction provenance, not permission. Actual writes retain store actor/
// epoch checks. No entry, registration mutator or scientific state is exported.
const toolFieldWriterEntries=new WeakMap();
export function workspaceToolFieldWriterMatches(writer,entry){
  return !!entry&&toolFieldWriterEntries.get(writer)===entry&&store.actorAvailable(entry.actor)&&store.actorVersion()===entry.epoch;
}
// Only an actual tool-field writer can classify its own original value. Generic
// React setters retain their existing behavior and acquire no store authority.
export function writeWorkspaceToolUserDraft(writer,next){
 const entry=toolFieldWriterEntries.get(writer);
 if(!entry)return writer(next);
 if(!workspaceToolFieldWriterMatches(writer,entry))return null;
 return store.setUserWithReceipt(entry,next);
}
export function writeWorkspaceToolDerivedDraft(writer,next){
 const entry=toolFieldWriterEntries.get(writer);if(!entry)return writer(next);
 if(!workspaceToolFieldWriterMatches(writer,entry))return null;
 return store.setDerivedWithReceipt(entry,next);
}
function useFieldActor(){return useSyncExternalStore(store.subscribeActor,store.actorVersion,store.actorVersion);}
export const workspaceFieldDiagnostics=()=>store.diagnostics();
export const readWorkspaceToolDraftStatus=owner=>store.status(owner);
export const readWorkspaceToolField=(owner,panel,field,initial)=>store.value(store.acquire(owner,panel,field,initial));
export const workspaceFieldReceiptCurrent=receipt=>store.receiptCurrent(receipt);
export function useWorkspaceFieldReceipt(workspaceId,panel,field,initial){
  useFieldActor();
  const entry=store.acquire(workspaceId,panel,field,initial);
  return useSyncExternalStore(useCallback(listener=>store.subscribe(entry,listener),[entry]),useCallback(()=>store.receipt(entry),[entry]));
}
export function useWorkspaceField(workspaceId,panel,field,initial,acceptSavedValue){
  useFieldActor();
  const entry=store.acquire(workspaceId,panel,field,initial,acceptSavedValue);
  const value=useSyncExternalStore(useCallback(listener=>store.subscribe(entry,listener),[entry]),useCallback(()=>store.value(entry),[entry]));
  const set=useCallback(next=>store.set(entry,next),[entry]);
  // Plain provider/Models fields retain their original setter and entry too.
  // Classification is opt-in at the actual user producer, never on construction.
  toolFieldWriterEntries.set(set,entry);
  return [value,set];
}
export function useToolDraftStatus(workspaceId){
  const actorVersion=useFieldActor();
  return useSyncExternalStore(useCallback(listener=>store.subscribeStatus(workspaceId,listener),[workspaceId,actorVersion]),useCallback(()=>store.status(workspaceId),[workspaceId,actorVersion]));
}
export function useWorkspaceToolField(workspaceId,panel,kind,field,initial){
  useFieldActor();
  const {entry,migration,initialOrigin}=acquireToolField(store,workspaceId,panel,kind,field,initial);
  const value=useSyncExternalStore(useCallback(listener=>store.subscribe(entry,listener),[entry]),useCallback(()=>store.value(entry),[entry]));
  useEffect(()=>{for(const item of [migration,entry])if(item.persist&&!item.saved&&!item.storageError){if(item===entry&&field==='input'&&initialOrigin==='default')store.setDerivedWithReceipt(item,store.value(item));else store.set(item,store.value(item));}},[migration,entry]);
  const writer=useMemo(()=>{const write=next=>store.set(entry,next);toolFieldWriterEntries.set(write,entry);return write;},[entry]);
  return [value,writer];
}
export function useWorkspaceToolWriter(){
  const actorVersion=useFieldActor();
  return useCallback((workspaceId,panel,kind,patch)=>{
    setWorkspaceToolFields(workspaceId,panel,kind,patch,actorVersion);
  },[actorVersion]);
}
// Imperative callers must supply an epoch captured by their owning interaction.
// Omitting the authority never borrows whichever account is currently active.
export function setWorkspaceToolFields(workspaceId,panel,kind,patch,actorVersion){
  if(!Number.isInteger(actorVersion)||store.actorVersion()!==actorVersion)return;
  writeToolFields(store,workspaceId,panel,kind,patch);
}
