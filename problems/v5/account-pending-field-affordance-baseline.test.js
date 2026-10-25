import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {createModalSession,modalOwnerKey} from '../../shared/modal-session.js';
import {mountedChrome,chromeText} from '../../tests/helpers/mounted-workspace-chrome.js';

// Separate review baseline OUTSIDE default tests; frozen Account90 cohort is
// unchanged. Real child/hooks/native props, not browser typing or auth dispatch.
for(const phase of ['pending','unknown'])test(`actual guest ${phase} credential fields advertise the same non-editable state their current guard enforces`,async()=>{
 const owner={phase,userId:null},session=createModalSession(modalOwnerKey(null,null)),calls=[];
 const props={guest:true,userName:'Prior guest',mode:'register',name:'Retained name',email:'retained@example.test',password:'retained private password',pending:phase==='pending',sessionUnknown:phase==='unknown',accountOwner:owner,isCurrentAccountOwner:expected=>expected===owner&&expected.phase==='verified',captureModalSession:()=>session.capture(),isCurrentModalSession:token=>session.isCurrent(token),onNameChange:event=>calls.push(event),onEmailChange:event=>calls.push(event),onPasswordChange:event=>calls.push(event),onRetrySession:()=>calls.push('retry')};
 await mountedChrome('AccountDialog',props,async f=>{
  const fields=f.env.nativeNodes().filter(node=>node.tag==='input');assert.equal(fields.length,3);for(const field of fields)await act(async()=>field.props.onChange({target:{value:'Attempted newer text'}}));assert.deepEqual(calls,[],'approved verified-only preparation guard denies these pending/unknown edits');
  assert.ok(fields.every(field=>field.props.readOnly===true||field.props.disabled===true),'visible fields must advertise their actual unavailable editing capability');
  const reason=f.env.nativeNodes().find(node=>node.props['aria-label']==='Account preparation status');assert.ok(reason);assert.match(chromeText({props:reason.props}),phase==='pending'?/Wait for.*verification/:/Retry session check/);assert.deepEqual(fields.map(field=>field.props.value),[props.name,props.email,props.password]);
  if(phase==='unknown'){const retry=f.env.nativeNodes().find(node=>node.tag==='button'&&node.props.children==='Retry session check');assert.equal(retry.props.disabled,false);await act(async()=>retry.props.onClick());assert.deepEqual(calls,['retry']);}
 });
});
