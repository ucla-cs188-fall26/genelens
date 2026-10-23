import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useEvidenceScaleSettingsCatalog} from '../src/use-evidence-scale-settings-catalog.js';
import {prepareEvidenceScaleSettings,currentEvidenceScaleTarget,parseEvidenceScaleSettingsId,evidenceScaleRowsForTrack,searchEvidenceScaleSettings} from '../shared/evidence-scale-settings.js';
import {searchWorkspaceCommands,dispatchWorkspaceCommand} from '../shared/workspace-command-registry.js';
import {settingsDestinationPanel} from '../shared/workspace-settings-destinations.js';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
const source=(id='SIMULATED-source')=>({id,label:'SIMULATED same signal',kind:'signal',type:'bigWig',source:'UCSC',assembly:'hg38',catalogId:'SIMULATED-provider',sourceTrack:'SIMULATED-provider',hubUrl:'https://signal.example.invalid/'+'x'.repeat(1500),sourceVersion:'SIMULATED-v1',units:'SIMULATED units',features:[]});
async function mounted(run){
 let props={owner:{},workspaceId:'SIMULATED-evidence-document',tracks:[source()],readOnly:false},allowed=true,current,root;const early=[];
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 function View(){current=useEvidenceScaleSettingsCatalog({...props,readCurrent:()=>props,isCurrent:()=>allowed}).catalog;early.push(current.isCurrent());return null;}
 try{const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});const render=()=>act(async()=>root.render(React.createElement(View)));await render();
  await run({get catalog(){return current;},get props(){return props;},early,render,replace:patch=>{props={...props,...patch};},revoke:()=>{allowed=false;},allow:()=>{allowed=true;},unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
test('actual evidence hook denies uncommitted admission and preserves source authority through feature-only refresh',()=>mounted(async f=>{
 assert.equal(f.early[0],false);const catalog=f.catalog,row=catalog.rows.find(row=>row.control==='minimum');assert.equal(catalog.isCurrent(),true);assert.equal(settingsDestinationPanel(row.id),'collection');assert.equal(parseEvidenceScaleSettingsId(row.id).control,'minimum');
 const refreshed={...f.props.tracks[0],features:[{id:'SIMULATED-new-observation',start:1,end:2,value:1}]};f.replace({tracks:[refreshed]});assert.equal(catalog.isCurrent(),true);await f.render();assert.equal(f.catalog,catalog);assert.equal(currentEvidenceScaleTarget(row.id,catalog).track,refreshed,'late lookup uses current admitted evidence, not saved overlays or old feature bodies');
}));
test('full source tails, units/schema, membership and readonly transitions revoke before render',()=>mounted(async f=>{
 for(const patch of [{hubUrl:f.props.tracks[0].hubUrl+'?tail=changed'},{units:'OTHER units'},{type:'bed',kind:'genes'}]){
  const old=f.catalog,id=old.rows[0].id,original=f.props.tracks[0];f.replace({tracks:[{...original,...patch}]});assert.equal(old.isCurrent(),false);assert.equal(currentEvidenceScaleTarget(id,old),null);await f.render();assert.equal(currentEvidenceScaleTarget(id,f.catalog),null);f.replace({tracks:[original]});await f.render();assert.equal(currentEvidenceScaleTarget(id,f.catalog),null);
 }
 const old=f.catalog,id=old.rows[0].id;f.replace({readOnly:true});assert.equal(old.isCurrent(),false);await f.render();const commands=searchWorkspaceCommands('SIMULATED-source scale minimum',{evidenceScaleSettingsCatalog:f.catalog},{'settings.layers.signal-scale':()=>assert.fail('Readonly cannot dispatch')});assert.equal(commands.length,1);assert.equal(commands[0].enabled,false);assert.match(commands[0].disabledReason,/read-only|historical/);assert.equal(currentEvidenceScaleTarget(id,f.catalog),null);
}));
test('supplied outer current-owner guard retires account/reference/history epochs; restoration cannot transfer handles',()=>mounted(async f=>{
 const old=f.catalog,id=old.rows[0].id;f.revoke();assert.equal(old.isCurrent(),false);assert.equal(currentEvidenceScaleTarget(id,old),null);
 f.replace({owner:{}});await f.render();f.allow();await f.render();assert.equal(old.isCurrent(),false);assert.equal(currentEvidenceScaleTarget(id,f.catalog),null);const fresh=f.catalog,next=fresh.rows[0].id;assert.ok(currentEvidenceScaleTarget(next,fresh));
 f.replace({workspaceId:'SIMULATED-other'});assert.equal(fresh.isCurrent(),false);await f.render();f.replace({workspaceId:'SIMULATED-evidence-document'});await f.render();assert.equal(currentEvidenceScaleTarget(next,f.catalog),null);const last=f.catalog,lastId=last.rows[0].id;await f.unmount();assert.equal(last.isCurrent(),false);assert.equal(currentEvidenceScaleTarget(lastId,last),null);
}));
test('same-name evidence rows stay distinct, copied claims and retired opaque IDs never grant dispatch',()=>mounted(async f=>{
 f.replace({tracks:[source('SIMULATED-one'),{...source('SIMULATED-two'),sourceVersion:'SIMULATED-v2'}]});await f.render();const claim=f.catalog,allRows=searchWorkspaceCommands('SIMULATED same signal scale minimum',{evidenceScaleSettingsCatalog:claim},{'settings.layers.signal-scale':()=>{}}),rows=allRows.filter(row=>!parseEvidenceScaleSettingsId(row.id)?.shared);assert.equal(rows.length,2);assert.equal(allRows.filter(row=>parseEvidenceScaleSettingsId(row.id)?.shared).length,1);assert.notEqual(rows[0].id,rows[1].id);assert.equal(currentEvidenceScaleTarget(rows[0].id,{...claim}),null);
 const calls=[],ownerToken={},handlers={'settings.layers.signal-scale':metadata=>calls.push(metadata.command.id)},readContext=()=>({ownerToken,evidenceScaleSettingsCatalog:f.catalog});assert.equal(dispatchWorkspaceCommand(rows[1].id,{readContext,readHandlers:()=>handlers,expectedOwner:{}}).executed,false);assert.equal(dispatchWorkspaceCommand(rows[1].id,{readContext,readHandlers:()=>handlers,expectedOwner:ownerToken}).executed,true);assert.deepEqual(calls,[rows[1].id]);f.revoke();assert.equal(dispatchWorkspaceCommand(rows[1].id,{readContext,readHandlers:()=>handlers,expectedOwner:ownerToken}).executed,false);assert.deepEqual(calls,[rows[1].id]);
}));
test('metadata-only45-source discovery is bounded40 with180 truthful controls and exact refinement',async()=>{
 let reads=0;const tracks=Array.from({length:45},(_,i)=>{const track=source('SIMULATED-'+i);Object.defineProperty(track,'features',{get(){reads++;assert.fail('No science body reads');}});return track;}),catalog={workspaceId:'SIMULATED',tracks,readOnly:false,isCurrent:()=>true},handlers={'settings.layers.signal-scale':()=>assert.fail('Search must not mutate')},context={evidenceScaleSettingsCatalog:catalog};
 const inventory=searchEvidenceScaleSettings('SIMULATED same signal scale',catalog,{},300);assert.equal(inventory.rows.filter(row=>!parseEvidenceScaleSettingsId(row.id).shared).length,180);assert.equal(inventory.rows.filter(row=>parseEvidenceScaleSettingsId(row.id).shared).length,49);
 const rows=searchWorkspaceCommands('SIMULATED same signal scale',context,handlers);assert.equal(rows.length,40);assert.deepEqual(rows.scaleSummary,{matching:229,shown:40});assert.equal(reads,0);assert.equal(new Set(rows.map(row=>row.id)).size,40);
 const allExact=searchWorkspaceCommands('SIMULATED-44 scale maximum',context,handlers),exact=allExact.filter(row=>!parseEvidenceScaleSettingsId(row.id)?.shared);assert.equal(exact.length,1);assert.equal(allExact.filter(row=>parseEvidenceScaleSettingsId(row.id)?.shared).length,1);assert.equal(currentEvidenceScaleTarget(exact[0].id,catalog).track,tracks[44]);
 await mountedChrome('CommandPaletteDialog',{initialQuery:'SIMULATED same signal scale',context,handlers},({all})=>assert.match(chromeText(all.find(node=>node.props.role==='status')),/Showing 40 of 229 matching signal-scale control destinations/));assert.equal(reads,0);
});
test('non-signal sources produce no fake fields; duplicate current IDs disable routes without selecting first',()=>{
 const one=source(),two={...source(),sourceVersion:'other'},catalog={workspaceId:'SIMULATED',tracks:[one,two,{id:'gene',kind:'genes',type:'bed',features:[]}],readOnly:false,isCurrent:()=>true};
 assert.equal(prepareEvidenceScaleSettings(catalog).length,8);const allCommands=searchWorkspaceCommands('SIMULATED-source scale minimum',{evidenceScaleSettingsCatalog:catalog},{'settings.layers.signal-scale':()=>assert.fail('Ambiguous')}),commands=allCommands.filter(row=>!parseEvidenceScaleSettingsId(row.id)?.shared);assert.equal(commands.length,2);assert.equal(allCommands.filter(row=>parseEvidenceScaleSettingsId(row.id)?.shared).length,1);assert.ok(allCommands.every(row=>!row.enabled&&/ambiguous|Multiple/.test(row.disabledReason)));assert.equal(currentEvidenceScaleTarget(commands[0].id,catalog),null);assert.deepEqual(evidenceScaleRowsForTrack(catalog,one),[]);assert.equal(parseEvidenceScaleSettingsId(commands[0].id+'extra'),null);
});

test('missing explicit evidence readonly authority cannot admit a dynamic scale destination',()=>mounted(async f=>{
 const old=f.catalog,id=old.rows[0].id;f.replace({readOnly:undefined});assert.equal(old.isCurrent(),false,'missing read authority is not equivalent to known editable');await f.render();assert.equal(f.catalog.isCurrent(),false);assert.equal(currentEvidenceScaleTarget(id,f.catalog),null);
}));
