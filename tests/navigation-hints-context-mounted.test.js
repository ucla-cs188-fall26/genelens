import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {navigationHints} from '../shared/navigation-hints.js';
const readCommand=id=>({id,label:id==='view.head-on'?'Reset to head-on view':id,enabled:id!=='annotate.select',disabledReason:'Wait for the current operation.'});
test('scope remains explicit when the active orbit tool supports read-only navigation',()=>{
 assert.equal(navigationHints({mode:'orbit',readOnly:true}).scopeLabel,'Editing unavailable in this context');assert.equal(navigationHints({mode:'orbit',replaying:true}).scopeLabel,'Historical replay');assert.equal(navigationHints({mode:'orbit'}).scopeLabel,'Live workspace');
});
for(const mode of ['highlight','pin','text','draw','view-sketch'])test(mode+' guidance never promises camera drag in an authoring mode',()=>{
 const live=navigationHints({mode,level:'sequence'}),readonly=navigationHints({mode,readOnly:true}),replay=navigationHints({mode,replaying:true});
 assert.doesNotMatch(live.interaction,/empty space to rotate/);assert.match(readonly.interaction,/unavailable/);assert.match(replay.keyboard,/F and Home.*unavailable/);assert.match(live.precision,/Ctrl\+click/);assert.doesNotMatch(live.precision,/Command\+click/);
});
test('highlight release guidance matches actual submit behavior instead of inventing an extra review',()=>{
 assert.match(navigationHints({mode:'highlight'}).interaction,/Release to submit/);assert.doesNotMatch(navigationHints({mode:'highlight'}).interaction,/Release to review/);
});
test('current-mode dialog links exact commands and rechecks scope before invoking',()=>{
 let current=true;const calls=[];
 return mountedChrome('NavigationHintsDialog',{mode:'highlight',readOnly:false,replaying:false,level:'sequence',scope:{isCurrent:()=>current},readCommand,onCommand:id=>calls.push(id),onClose(){},onDismiss(){}},async({env})=>{
  const guidance=env.nativeNodes().find(node=>node.props['aria-label']==='Schematic genome workspace guidance');assert.match(chromeText(guidance),/Highlight interval/);assert.doesNotMatch(chromeText(guidance),/Drag empty space to rotate/);
  const reset=env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)==='Reset to head-on view');await act(async()=>reset.props.onClick());assert.deepEqual(calls,['view.head-on']);current=false;await act(async()=>reset.props.onClick());assert.deepEqual(calls,['view.head-on']);
  const blocked=env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)==='annotate.select');assert.equal(blocked.props.disabled,true);assert.equal(chromeText(env.nativeNodes().find(node=>node.props.id===blocked.props['aria-describedby'])),'Wait for the current operation.');
 });
});
