import { useEffect, useSyncExternalStore } from 'react';
import { api } from './api.js';
import { createWorkspaceJobService } from './workspace-jobs.js';

export const workspaceJobs = createWorkspaceJobService({ request: api });
// Mount once in App, outside layout and panel presentation. Explicit replay
// pauses live reconciliation; exiting replay discovers saved jobs again.
export function useWorkspaceJobLifecycle(workspaceId, replay = false) {
  useEffect(() => {
    if (replay) { workspaceJobs.suspend(); return; }
    workspaceJobs.resume();
    if (workspaceId) workspaceJobs.refresh(workspaceId);
  }, [workspaceId, replay]);
}
export function useWorkspaceJobs(workspaceId) {
  return useSyncExternalStore(listener => workspaceJobs.subscribe(workspaceId, listener), () => workspaceJobs.snapshot(workspaceId));
}
