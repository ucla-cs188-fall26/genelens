import test from 'node:test';
import assert from 'node:assert/strict';
import {createActionStatus} from '../shared/action-status.js';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';

function inputs(extra={}){
 const identity={workspaceId:'w',userId:'u'};
 return {commands:{resolve:id=>({id,enabled:true,label:id}),invoke:()=>{}},statusProps:{actionStatus:createActionStatus(()=>identity),statusIdentity:identity,online:true,viewDirty:{current:false},...extra}};
}
const status=all=>all.find(node=>node.props.role==='status');

test('actual quiet status omits routine healthy collaboration and retains pending operation subscription',async()=>{
 const props=inputs();
 await mountedChrome('WorkspaceQuietStatus',props,({all})=>assert.equal(all.length,0));
 props.statusProps.actionStatus.setPending(1);
 await mountedChrome('WorkspaceQuietStatus',props,({all})=>assert.match(chromeText(status(all)),/Syncing changes/));
});

test('actual quiet status exposes every incomplete evidence state, including declared incomplete coverage',async()=>{
 for(const evidence of [[{status:'waiting'}],[{status:'unsupported'}],[{status:'ready',completeness:{complete:false}}]]){
  await mountedChrome('WorkspaceQuietStatus',{...inputs(),evidence},({all})=>{
   assert.match(chromeText(status(all)),/1 evidence layers incomplete/);
   assert.ok(all.some(node=>node.type==='button'&&chromeText(node)==='Evidence status'));
  });
 }
});

test('actual quiet status never reports saved success alongside a current sync failure or waiting intent',async()=>{
 await mountedChrome('WorkspaceQuietStatus',inputs({syncError:'Storage denied'}),({all})=>{
  assert.match(chromeText(status(all)),/Storage denied/);
  assert.doesNotMatch(chromeText(status(all)),/all changes saved/);
 });
 await mountedChrome('WorkspaceQuietStatus',inputs({retryState:'waiting-intent'}),({all})=>{
  assert.ok(status(all),'retained intent must remain discoverable');
  assert.doesNotMatch(chromeText(status(all)),/all changes saved/);
 });
});

test('actual quiet status does not expose another owner recovery inventory',async()=>{
 const props=inputs();props.statusProps.actionStatus.setRecovery(3,{workspaceId:'other',userId:'u'});
 await mountedChrome('WorkspaceQuietStatus',props,({all})=>assert.equal(all.length,0));
});
