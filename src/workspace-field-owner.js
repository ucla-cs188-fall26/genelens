import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
import {acquireOwnedRecordedInspectionCandidate} from './owned-recorded-inspection-candidate.js';

// Application drafts never use the generic store's legacy compatibility mode.
export const workspaceFieldStore=createWorkspaceFieldStore({requireActor:true,acquireRecordedCandidate:acquireOwnedRecordedInspectionCandidate});
export const activateWorkspaceFieldActor=actor=>workspaceFieldStore.activateActor(actor);
