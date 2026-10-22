import test from 'node:test';
import assert from 'node:assert/strict';
import {parseOverlaySettingsId} from '../shared/overlay-settings.js';
import {searchWorkspaceCommands,resolveWorkspaceCommand,dispatchWorkspaceCommand,workspaceCommands} from '../shared/workspace-command-registry.js';
function fixture(){const tracks=Array.from({length:45},(_,index)=>({id:'SIMULATED-'+index,label:'SIMULATED bounded signal',source:'UCSC',assembly:'hg38',kind:'signal'})),state={overlays:Object.fromEntries(tracks.map(track=>[track.id,true])),tracks},owner={};let reads=0,current=true;const catalog={workspaceId:'SIMULATED-work',get state(){reads++;return state;},isCurrent:()=>current},context={ownerToken:owner,overlaySettingsCatalog:catalog},calls=[],handlers={'settings.layers.overlay':metadata=>calls.push(metadata.command.id)};return {state,context,handlers,owner,calls,get reads(){return reads;},retire:()=>{current=false;}};}
test('one synchronous overlay search admits current header snapshot once, not once per40 returned rows; dispatch still revalidates',()=>{
 const f=fixture(),rows=searchWorkspaceCommands('SIMULATED bounded signal',f.context,f.handlers);assert.equal(rows.length,40);assert.equal(rows.overlaySummary.matching,45);assert.equal(f.reads,1,'one current helper snapshot per query, no repeated header reconstruction in formatting');
 const id=rows[0].id;f.retire();assert.equal(dispatchWorkspaceCommand(id,{readContext:()=>f.context,readHandlers:()=>f.handlers,expectedOwner:f.owner}).executed,false);assert.deepEqual(f.calls,[],'a previously formatted result is not an asynchronous permit');
});
test('declared settings/visibility and inherited source-group keywords reach bounded exact overlay destinations',()=>{
 const f=fixture();for(const query of ['settings visibility SIMULATED','settings visible SIMULATED','Evidence layers SIMULATED']){const rows=searchWorkspaceCommands(query,f.context,f.handlers);assert.equal(rows.filter(row=>parseOverlaySettingsId(row.id)).length,40,query);assert.deepEqual(rows.overlaySummary,{matching:45,shown:40});}
});
test('private synchronous formatter preserves static permission/checked/reason parity with full current resolution',()=>{
 const ids=['view.theme','workspace.new','settings.layers'],handlers=Object.fromEntries(ids.map(id=>[id,()=>{}])),context={canEdit:false,readOnly:true,commandState:{'view.theme':{checked:true},'settings.layers':{enabled:false,reason:'SIMULATED current prerequisite'}}};
 for(const id of ids){const command=workspaceCommands.find(command=>command.id===id);assert.ok(command);const result=searchWorkspaceCommands(command.label,context,handlers).find(row=>row.id===id);assert.deepEqual(result,resolveWorkspaceCommand(id,context,handlers));}
});
