import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createActionStatus} from '../shared/action-status.js';
import {mountedChrome,chromeText as text} from './helpers/mounted-workspace-chrome.js';
const source=await readFile(new URL('../src/WorkspaceStatusbar.jsx',import.meta.url),'utf8');
const defaults={actionStatus:createActionStatus(()=>({workspaceId:'w',userId:'u'})),statusIdentity:{workspaceId:'w',userId:'u'},viewDirty:{current:false},online:true,syncPaused:false,canToggleSync:true,genome:'hg38',chrom:'chr11',sequenceLength:1234};
test('production statusbar preserves footer DOM and canonical status subscription inputs',()=>{
 const props={...defaults,draftPending:true,busy:'Saving',syncPaused:true};
 return mountedChrome('WorkspaceStatusbar',props,({all,env})=>{
  const footer=all.find(node=>node.type==='footer');assert.equal(footer.props.className,'app-footer studio-statusbar');
  const spans=footer.props.children.filter(child=>child?.props?.tag==='span');assert.equal(spans.length,3);assert.equal(spans[0].props.className,'save-state');
  assert.deepEqual(env.status,{store:props.actionStatus,identity:props.statusIdentity,draftPending:true,busy:'Saving',viewDirtyRef:props.viewDirty,online:true,footer:true,syncPaused:true});
  assert.match(text(footer),/UCSC reference data · source evidence mapped to working copies · Schematic/);assert.match(text(footer),/chr11/);assert.ok(text(footer).includes((1234).toLocaleString()));
 });
});
test('production statusbar delegates sync, retry and conflict callbacks without controller ownership',async()=>{
 const calls=[],toggle=()=>calls.push('toggle'),retry=()=>calls.push('retry'),review=()=>calls.push('review');
 for(const retryState of ['exhausted','permanent'])await mountedChrome('WorkspaceStatusbar',{...defaults,retryState,onToggleSync:toggle,onRetry:retry,onReviewRejected:review},({all})=>{const buttons=all.filter(node=>node.type==='button');assert.equal(buttons.length,2);assert.equal(buttons[0].props.onClick,toggle);assert.equal(buttons[1].props.onClick,retryState==='exhausted'?retry:review);buttons[1].props.onClick();});
 assert.deepEqual(calls,['retry','review']);
 await mountedChrome('WorkspaceStatusbar',{...defaults,canToggleSync:false,syncPaused:true,syncError:'Storage denied'},({all})=>{const button=all.find(node=>node.type==='button');assert.equal(button.props.disabled,true);assert.equal(text(button),'Resume syncing');assert.equal(text(all.find(node=>node.props.role==='alert')),'Storage denied');});
});
test('production statusbar retains retry copy and source disclosure for every presentation state',async()=>{
 for(const [retryState,expected]of [['waiting','Automatic save retry 2/3 in 2s'],['retrying','Automatic save retry 1/3'],['exhausted','Automatic save retries exhausted; draft retained. Use Retry pending saves to try again.'],['permanent','Automatic save retry stopped; review the retained operation.']])await mountedChrome('WorkspaceStatusbar',{...defaults,retryState,retryAttempt:1,retryNextDelay:2000},({all})=>assert.equal(text(all.find(node=>node.props.role==='status')),expected));
 for(const [extra,expected]of [[{source:'SIMULATED',unknownSequence:true},'SIMULATED · unknown sequence shown as N'],[{source:'SIMULATED'},'SIMULATED · synthetic sequence'],[{genome:'custom'},'Project sequence · custom coordinates']])await mountedChrome('WorkspaceStatusbar',{...defaults,...extra},({all})=>assert.ok(text(all.find(node=>node.type==='footer')).includes(expected)));
 for(const retryState of [null,undefined,'idle'])await mountedChrome('WorkspaceStatusbar',{...defaults,retryState},({all})=>assert.equal(all.filter(node=>node.props.role==='status').length,0));
});
test('App retains render-time retry identity filtering and live ref callback lookup',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 assert.match(app,/retryState:recoveryRetryStatus\?\.workspaceId===work\.id&&recoveryRetryStatus\?\.userId===user\.id\?recoveryRetryStatus\.status:null/);
 assert.match(app,/onRetry:\(\)=>recoveryRetry\.current\?\.controller\.start\(\)/);
 assert.match(app,/statusIdentity:statusIdentity\.current/);assert.match(app,/onToggleSync:\(\)=>setSyncPaused\(syncIdentity,!syncPause\.paused\)/);
 assert.match(app,/<WorkspaceStatusbar \{\.\.\.workspaceStatusProps\}/);assert.match(app,/<WorkspaceStatusDialog statusProps=\{workspaceStatusProps\}/);
 assert.doesNotMatch(source,/useState|useEffect|recoveryRetry\.current|setSyncPaused\(/);
});
