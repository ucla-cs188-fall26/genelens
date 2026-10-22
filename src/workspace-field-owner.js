import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';

// Application drafts never use the generic store's legacy compatibility mode.
export const workspaceFieldStore=createWorkspaceFieldStore({requireActor:true});
export const activateWorkspaceFieldActor=actor=>workspaceFieldStore.activateActor(actor);
