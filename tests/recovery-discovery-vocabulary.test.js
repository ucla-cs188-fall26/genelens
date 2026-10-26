import test from 'node:test';
import assert from 'node:assert/strict';
import {searchWorkspaceCommands,resolveWorkspaceCommand,dispatchWorkspaceCommand} from '../shared/workspace-command-registry.js';
// Pure actual registry test. No server, React host, persistent storage, source
// constructor, provider, model execution or scientific dispatch is involved.
for(const query of ['outcome unknown','original requests','original sketch requests','preserved edit proposals'])test('existing recovery copy is searchable through the same route: '+query,()=>{
 let opened=0;const handlers={'recovery.open':()=>{opened++;}};
 const results=searchWorkspaceCommands(query,{readOnly:true,replaying:true,canEdit:false},handlers),routes=results.filter(command=>command.id==='recovery.open');assert.equal(routes.length,1,'existing user-facing recovery terminology has no exact destination');assert.equal(routes[0].enabled,true);assert.equal(opened,0,'discovery must not dispatch recovery');
});
test('original recovery query and current readonly route remain existing inspection, not a mutation permission bypass',()=>{
 let opened=0;const owner={},handlers={'recovery.open':()=>{opened++;return 'opened-original-dialog';}},context={ownerToken:owner,readOnly:true,replaying:true,canEdit:false};assert.equal(searchWorkspaceCommands('recovery',context,handlers).filter(command=>command.id==='recovery.open').length,1);assert.equal(resolveWorkspaceCommand('recovery.open',context,handlers).enabled,true);assert.equal(opened,0);const result=dispatchWorkspaceCommand('recovery.open',{readContext:()=>context,readHandlers:()=>handlers,expectedOwner:owner});assert.equal(result.executed,true);assert.equal(result.value,'opened-original-dialog');assert.equal(opened,1);assert.equal(dispatchWorkspaceCommand('recovery.open',{readContext:()=>context,readHandlers:()=>handlers,expectedOwner:{}}).executed,false);assert.equal(opened,1);assert.equal(resolveWorkspaceCommand('recovery.open',context,{}).enabled,false);
});
