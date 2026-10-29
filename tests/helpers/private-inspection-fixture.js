import {createWorkspaceFieldStore} from '../../shared/workspace-field-store.js';

// Extracted callback tests start outside recorded inspection. Use a real store
// and entry so the production predicate still reads its actual dependency.
export function privateInspectionFixture(){
  const workspaceFieldStore=createWorkspaceFieldStore({storage:()=>null});
  const inspectionEntry=workspaceFieldStore.acquire('extracted-callback','optimization','recordInspection',null);
  return {workspaceFieldStore,inspectionEntry};
}
