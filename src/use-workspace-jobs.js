import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import { api } from './api.js';
import { createWorkspaceJobService } from './workspace-jobs.js';

export const workspaceJobs = createWorkspaceJobService({ request: api,
  readPaused:id=>localStorage.getItem(`biolens:monitor-paused:${id}`)==='true',
  writePaused:(id,paused)=>{const key=`biolens:monitor-paused:${id}`;if(paused)localStorage.setItem(key,'true');else localStorage.removeItem(key);},
});
// Mount once in App, outside layout and panel presentation. Explicit replay
// pauses live reconciliation; exiting replay discovers saved jobs again.
export function useWorkspaceJobLifecycle(workspaceId, replay = false, userId = null) {
  useLayoutEffect(()=>{workspaceJobs.bindActor(userId);},[userId]);
  useEffect(() => {
    if (replay) { workspaceJobs.suspend(); return; }
    workspaceJobs.resume();
    if (workspaceId) workspaceJobs.refresh(workspaceId);
  }, [workspaceId, replay,userId]);
}
export function useWorkspaceJobs(workspaceId) {
  return useSyncExternalStore(listener => workspaceJobs.subscribe(workspaceId, listener), () => workspaceJobs.snapshot(workspaceId));
}
