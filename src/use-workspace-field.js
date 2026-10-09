import {useCallback,useSyncExternalStore} from 'react';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
const store=createWorkspaceFieldStore();
export function useWorkspaceField(workspaceId,panel,field,initial){
  const entry=store.acquire(workspaceId,panel,field,initial);
  const value=useSyncExternalStore(useCallback(listener=>store.subscribe(entry,listener),[entry]),useCallback(()=>store.value(entry),[entry]));
  const set=useCallback(next=>store.set(entry,next),[entry]);
  return [value,set];
}
export function useToolDraftStatus(workspaceId){
  return useSyncExternalStore(useCallback(listener=>store.subscribeStatus(workspaceId,listener),[workspaceId]),useCallback(()=>store.status(workspaceId),[workspaceId]));
}
