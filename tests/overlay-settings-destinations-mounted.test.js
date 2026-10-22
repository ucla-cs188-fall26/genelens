import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {evidenceSourceIdentity} from '../shared/evidence-source-identity.js';
import {searchWorkspaceCommands} from '../shared/workspace-command-registry.js';
import {createActionStatus} from '../shared/action-status.js';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';

const workspaceId='SIMULATED-overlay-document';
const tracks=['one','two'].map((value,index)=>({id:'SIMULATED-source-'+value,label:'SIMULATED identical signal',kind:'signal',source:'UCSC',assembly:'hg38',catalogId:'SIMULATED-provider-row',sourceTrack:'SIMULATED-shared-provider',hubUrl:`https://${value}.example.invalid/hub.txt`,sourceSample:'SIMULATED-sample-'+index,sourceVersion:'SIMULATED-version-1',features:[]}));
const state=tracks.reduce((value,track)=>applyAction(value,{id:track.id,type:'track',payload:track}),initialState());
// Proposed stable tuple protocol, not an implemented source admission helper.
const exactId=(key,track)=>'settings.layers.overlay:'+encodeURIComponent(JSON.stringify([workspaceId,key,track?['ucsc',evidenceSourceIdentity(track),track.sourceVersion??null]:['category',key]]));

test('same-name saved overlay sources require distinct exact settings entries, not provider alias/name matching',()=>{
 const identities=tracks.map(evidenceSourceIdentity);assert.notDeepEqual(identities[0],identities[1]);assert.equal(tracks[0].label,tracks[1].label);
 const ids=tracks.map(track=>exactId(track.id,track));assert.notEqual(ids[0],ids[1]);
 const context={overlaySettingsCatalog:{workspaceId,state,isCurrent:()=>true}},handlers={'settings.layers.overlay':()=>{throw Error('Search cannot toggle or navigate');}};
 const results=searchWorkspaceCommands('SIMULATED identical signal',context,handlers);
 assert.deepEqual(results.map(row=>row.id).sort(),ids.sort(),'each exact saved source must be searchable independently');
});

for(const key of ['genes',tracks[1].id])test(`existing actual overlay button ${key} lacks an exact original-control settings binding`,async()=>{
 const before=structuredClone(state),calls=[],track=tracks.find(track=>track.id===key),expectedId=exactId(key,track);
 const props={open:true,layout:'immersive',workspaceId,workspaceName:'SIMULATED overlay fixture',workspaces:[],assembly:state.genome,organisms:[],referenceSequences:[],referenceDisabled:true,overlays:state.overlays,tracks:state.tracks,evidenceKey:workspaceId+':live',evidenceReadOnly:false,evidenceTracks:[],online:true,actionStatus:createActionStatus(()=>({workspaceId,userId:'SIMULATED-actor'})),statusIdentity:{workspaceId,userId:'SIMULATED-actor'},viewDirty:{current:false},onToggleOverlay:(...args)=>calls.push(args)};
 await mountedChrome('WorkspaceCollectionSidebar',props,async({all})=>{
  const buttons=all.filter(node=>node.type==='button'&&node.props.className==='layer-toggle');assert.equal(buttons.length,7,'five original categories plus two actual saved source rows');
  const label=track?.label||'Genes & transcripts',matches=buttons.filter(node=>chromeText(node)===label);assert.equal(matches.length,track?2:1,'same-name originals remain separate controls');
  const button=track?matches[1]:matches[0];assert.equal(button.props['aria-pressed'],true);assert.equal(typeof button.props.onClick,'function');assert.deepEqual(calls,[]);assert.deepEqual(state,before);
  assert.equal(button.props['data-settings-control'],expectedId,'settings arrival must bind the same original button, not a new copy');
  assert.equal(all.filter(node=>node.props['data-settings-control']===expectedId).length,1);
  button.props.onClick();assert.deepEqual(calls,[[key,true]],'only deliberate existing button action delegates original key/value once');assert.deepEqual(state,before);
 });
});
