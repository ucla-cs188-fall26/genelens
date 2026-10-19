import {useCallback,useEffect,useSyncExternalStore} from 'react';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
import {acquireToolField,writeToolFields} from '../shared/tool-field-scope.js';
const store=createWorkspaceFieldStore();
export const workspaceFieldDiagnostics=()=>store.diagnostics();
export const readWorkspaceToolDraftStatus=owner=>store.status(owner);
export const readWorkspaceToolField=(owner,panel,field,initial)=>store.value(store.acquire(owner,panel,field,initial));
export function useWorkspaceField(workspaceId,panel,field,initial){
  const entry=store.acquire(workspaceId,panel,field,initial);
  const value=useSyncExternalStore(useCallback(listener=>store.subscribe(entry,listener),[entry]),useCallback(()=>store.value(entry),[entry]));
  const set=useCallback(next=>store.set(entry,next),[entry]);
  return [value,set];
}
export function useToolDraftStatus(workspaceId){
  return useSyncExternalStore(useCallback(listener=>store.subscribeStatus(workspaceId,listener),[workspaceId]),useCallback(()=>store.status(workspaceId),[workspaceId]));
}
export function useWorkspaceToolField(workspaceId,panel,kind,field,initial){
  const {entry,migration}=acquireToolField(store,workspaceId,panel,kind,field,initial);
  const value=useSyncExternalStore(useCallback(listener=>store.subscribe(entry,listener),[entry]),useCallback(()=>store.value(entry),[entry]));
  useEffect(()=>{for(const item of [migration,entry])if(item.persist&&!item.saved&&!item.storageError)store.set(item,store.value(item));},[migration,entry]);
  return [value,useCallback(next=>store.set(entry,next),[entry])];
}
export function setWorkspaceToolFields(workspaceId,panel,kind,patch){writeToolFields(store,workspaceId,panel,kind,patch);}
