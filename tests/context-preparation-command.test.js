import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveWorkspaceContextAction,workspaceCommands} from '../shared/workspace-command-registry.js';

test('dedicated annotation preparation uses shared eligibility without invoking highlight mutation or a fake palette route',()=>{
 let prepared=0;const callback=()=>prepared++;
 const command=resolveWorkspaceContextAction('annotate',{context:{canEdit:true},onAnnotationPrepare:callback});assert.equal(command.id,'context.annotate.prepare');assert.equal(command.enabled,true);assert.equal(command.sideEffect,'local-preparation');assert.equal(prepared,0);assert.equal(workspaceCommands.some(row=>row.id===command.id),false);
 for(const context of [{},{canEdit:false},{canEdit:true,readOnly:true},{canEdit:true,replaying:true}]){const unavailable=resolveWorkspaceContextAction('annotate',{context,onAnnotationPrepare:callback});assert.equal(unavailable.enabled,false);assert.match(unavailable.disabledReason,/Editing authority/);}
 assert.equal(resolveWorkspaceContextAction('annotate',{context:{canEdit:true}}).enabled,false);assert.equal(prepared,0);
});
test('remaining context routes resolve original shared descriptors without substituting original callback intent',()=>{
 const expected={frame:'view.frame',select:'annotate.select',edit:'edit.advanced',properties:'view.properties',search:'view.search'},handlers=Object.fromEntries(Object.values(expected).map(id=>[id,()=>assert.fail('resolution cannot execute an action')]));
 for(const [key,id]of Object.entries(expected)){const command=resolveWorkspaceContextAction(key,{context:{canEdit:true},handlers});assert.equal(command.id,id);assert.equal(command.enabled,true);}
 assert.equal(resolveWorkspaceContextAction('constructor'),null);assert.equal(resolveWorkspaceContextAction('__proto__'),null);
});
