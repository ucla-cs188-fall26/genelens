import {activateWorkspaceFieldActor,workspaceFieldStore} from '../../src/workspace-field-owner.js';
import {act} from 'react';

// Fixtures that bypass App/auth explicitly model the same verified lifecycle.
// Importing this helper does not activate an account or relax production guards.
export function createVerifiedToolActor(actorId){
  let version;
  function activate(next){act(()=>activateWorkspaceFieldActor(next));version=workspaceFieldStore.actorVersion();}
  activate(actorId);
  return {activate,retire(){if(workspaceFieldStore.actorVersion()===version)act(()=>activateWorkspaceFieldActor(null));}};
}

// Synthetic preparation fixtures may model an already-owned v2 draft. This is
// not migration of legacy v1 bytes, which remain covered by quarantine tests.
export const ownedToolDraftKey=(actor,workspace,panel,field)=>
  'biolens:tool-draft:v2:'+JSON.stringify([actor,workspace||'unscoped',panel,field]);
export const ownedToolDraftRecord=value=>JSON.stringify({version:2,value});
