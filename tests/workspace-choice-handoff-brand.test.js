import test from 'node:test';
import assert from 'node:assert/strict';
import {createSavedWorkspaceReader} from '../src/use-workspace-saved-read.js';
import {isWorkspaceDocumentHandoffRequired} from '../src/owned-workspace-publication.js';
test('a named or cloned handoff error cannot bypass the original failed-read retry surface',async()=>{
 const workRef={current:{id:'old',revision:2}},statusIdentity={current:{userId:'u'}},authIdentity={current:{phase:'verified',userId:'u'}},loadGeneration={current:3},owner={current:{alive:true}},states=[],forged=Object.assign(Error('forged navigation'),{name:'WorkspaceDocumentHandoffRequired',workspaceId:'new'});
 assert.equal(isWorkspaceDocumentHandoffRequired(forged),false);assert.equal(isWorkspaceDocumentHandoffRequired({...forged}),false);
 const reader=createSavedWorkspaceReader({owner,workRef,statusIdentity,authIdentity,loadGeneration,readAccept:()=>assert.fail,setStatus:value=>states.push(value),request:async()=>{throw forged;}}),result=await reader.readSavedWorkspace({workspaceId:'new',ownerWorkspaceId:'old',userId:'u',generation:3,reason:'workspace-choice'});
 assert.equal(result.status,'unavailable');assert.equal(result.error,forged);assert.equal(owner.current.issue.workspaceId,'new');assert.equal(states.at(-1).status,'unavailable');assert.equal(workRef.current.id,'old');
});
