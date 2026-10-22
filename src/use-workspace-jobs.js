import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import { api } from './api.js';
import { createWorkspaceJobService } from './workspace-jobs.js';
import {workspaceFieldStore} from './workspace-field-owner.js';

export const workspaceJobs = createWorkspaceJobService({ request: api,
  canDiscover:userId=>workspaceFieldStore.actorAvailable(userId),
  readPaused:id=>localStorage.getItem(`biolens:monitor-paused:${id}`)==='true',
  writePaused:(id,paused)=>{const key=`biolens:monitor-paused:${id}`;if(paused)localStorage.setItem(key,'true');else localStorage.removeItem(key);},
});
// Mount once in App, outside layout and panel presentation. Explicit replay
// pauses live reconciliation; exiting replay discovers saved jobs again.
export function useWorkspaceJobLifecycle(workspaceId, replay = false, userId = null) {
  const actorEpoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
  const available=workspaceFieldStore.actorAvailable(userId)&&userId!==null;
  useLayoutEffect(()=>{workspaceJobs.bindActor(available?userId:null,actorEpoch);},[userId,available,actorEpoch]);
  useEffect(() => {
    if (replay) { workspaceJobs.suspend(); return; }
    workspaceJobs.resume();
    if (workspaceId&&available) return workspaceJobs.watchWorkspace(workspaceId,userId);
  }, [workspaceId, replay,userId,available,actorEpoch]);
}
export function useWorkspaceJobs(workspaceId) {
  return useSyncExternalStore(listener => workspaceJobs.subscribe(workspaceId, listener), () => workspaceJobs.snapshot(workspaceId));
}
