import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useEvidenceScaleSettingsCatalog} from '../src/use-evidence-scale-settings-catalog.js';
import {useWorkspaceEvidenceScaleSettings} from '../src/use-workspace-evidence-scale-settings.js';
import {initialState,applyAction} from '../shared/model.js';
import {prepareEvidenceSharedScaleSettings,currentEvidenceScaleTarget,evidenceSharedScalePresentationKey,parseEvidenceScaleSettingsId,searchEvidenceScaleSettings} from '../shared/evidence-scale-settings.js';
import {signalScaleGroups} from '../shared/shared-signal-scale.js';
import {searchWorkspaceCommands,dispatchWorkspaceCommand} from '../shared/workspace-command-registry.js';
const source=id=>({id,label:'SIMULATED same signal',source:'UCSC',assembly:'hg38',sourceVersion:'SIMULATED-1',sourceTrack:id,hubUrl:'https://source.example.invalid/'+'x'.repeat(1500)+'/'+id,type:'bigWig',kind:'signal',units:'SIMULATED counts',features:[],scaleLock:[-2,4]});
async function mounted(run){
 let props={owner:{},workspaceId:'SIMULATED-shared-owner',tracks:[source('one'),source('two')],readOnly:false},allowed=true,catalog,root;const early=[];
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 function View(){catalog=useEvidenceScaleSettingsCatalog({...props,readCurrent:()=>props,isCurrent:()=>allowed}).catalog;early.push(catalog.isCurrent());return null;}
 try{const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});const render=()=>act(async()=>root.render(React.createElement(View)));await render();await run({get catalog(){return catalog;},get props(){return props;},early,render,replace:patch=>{props={...props,...patch};},revoke:()=>{allowed=false;},allow:()=>{allowed=true;},unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
test('shared opaque targets use actual committed catalog and original exact member identities',()=>mounted(async f=>{
 assert.equal(f.early[0],false);const catalog=f.catalog,rows=prepareEvidenceSharedScaleSettings(catalog);assert.equal(rows.length,6);assert.equal(catalog.rows.length,8,'individual row inventory remains unchanged');
 for(const row of rows){assert.equal(parseEvidenceScaleSettingsId(row.id).shared,true);assert.ok(currentEvidenceScaleTarget(row.id,catalog));assert.equal(currentEvidenceScaleTarget(row.id,{...catalog}),null);}
 const selects=rows.filter(row=>row.control==='select');assert.notEqual(selects[0].id,selects[1].id);assert.equal(currentEvidenceScaleTarget(selects[1].id,catalog).track,f.props.tracks[1]);
 const handlers={'settings.layers.signal-scale':()=>assert.fail('Search cannot run callback')};for(const row of searchWorkspaceCommands('shared signal scale',{evidenceScaleSettingsCatalog:catalog},handlers))assert.equal(searchWorkspaceCommands(row.label,{evidenceScaleSettingsCatalog:catalog},handlers).find(found=>found.id===row.id)?.id,row.id);
}));
test('feature/scale-only reorder retains shared handles and presentation key; changed source only resets affected group key',()=>mounted(async f=>{
 const old=f.catalog,rows=prepareEvidenceSharedScaleSettings(old),id=rows.find(row=>row.control==='maximum').id,key=evidenceSharedScalePresentationKey(old,signalScaleGroups(f.props.tracks)[0]);
 const [one,two]=f.props.tracks;f.replace({tracks:[{...two,scaleLock:[-3,7],features:[{value:1}]},one]});assert.ok(currentEvidenceScaleTarget(id,old));await f.render();assert.equal(f.catalog,old);assert.equal(evidenceSharedScalePresentationKey(f.catalog,signalScaleGroups(f.props.tracks)[0]),key);
 const other=[{...source('three'),units:'OTHER counts'},{...source('four'),units:'OTHER counts'}];f.replace({tracks:[...f.props.tracks,...other]});await f.render();const firstKey=evidenceSharedScalePresentationKey(f.catalog,signalScaleGroups(f.props.tracks)[0]),otherKey=evidenceSharedScalePresentationKey(f.catalog,signalScaleGroups(f.props.tracks)[1]);
 f.replace({tracks:f.props.tracks.map(track=>track.id==='three'?{...track,hubUrl:track.hubUrl+'changed-tail'}:track)});await f.render();assert.equal(evidenceSharedScalePresentationKey(f.catalog,signalScaleGroups(f.props.tracks)[0]),firstKey);assert.notEqual(evidenceSharedScalePresentationKey(f.catalog,signalScaleGroups(f.props.tracks)[1]),otherKey);
}));
test('source membership, units, owner ABA, read-only and unmount reject retained shared dispatch',()=>mounted(async f=>{
 const ownerToken={},calls=[],handlers={'settings.layers.signal-scale':metadata=>calls.push(metadata.command.id)},readContext=()=>({ownerToken,evidenceScaleSettingsCatalog:f.catalog});
 let row=prepareEvidenceSharedScaleSettings(f.catalog)[0];assert.equal(dispatchWorkspaceCommand(row.id,{readContext,readHandlers:()=>handlers,expectedOwner:ownerToken}).executed,true);assert.deepEqual(calls,[row.id]);
 f.replace({tracks:[f.props.tracks[0],{...f.props.tracks[1],units:'DIFFERENT units'}]});assert.equal(currentEvidenceScaleTarget(row.id,f.catalog),null);await f.render();assert.equal(prepareEvidenceSharedScaleSettings(f.catalog).length,0);
 f.replace({tracks:[source('one'),source('two')]});await f.render();assert.equal(currentEvidenceScaleTarget(row.id,f.catalog),null);row=prepareEvidenceSharedScaleSettings(f.catalog)[0];const old=f.catalog;f.revoke();assert.equal(currentEvidenceScaleTarget(row.id,old),null);f.replace({owner:{}});await f.render();f.allow();await f.render();assert.equal(currentEvidenceScaleTarget(row.id,f.catalog),null);
 f.replace({readOnly:true});await f.render();row=prepareEvidenceSharedScaleSettings(f.catalog)[0];const disabled=searchWorkspaceCommands('shared signal scale select one',{evidenceScaleSettingsCatalog:f.catalog},handlers);assert.equal(disabled.length,1);assert.equal(disabled[0].enabled,false);assert.equal(currentEvidenceScaleTarget(row.id,f.catalog),null);
 const last=f.catalog;await f.unmount();assert.equal(last.isCurrent(),false);assert.deepEqual(calls,[calls[0]]);
}));
test('metadata-only shared discovery retains bounded counts and fails closed for unknown units/duplicate IDs',()=>{
 let reads=0;const tracks=Array.from({length:45},(_,i)=>{const track=source('SIMULATED-'+i);Object.defineProperty(track,'features',{get(){reads++;assert.fail('No feature reads');}});return track;}),catalog={tracks,readOnly:false,isCurrent:()=>true};
 const result=searchEvidenceScaleSettings('SIMULATED',catalog,{},500);assert.equal(result.matching,229);assert.equal(result.rows.filter(row=>!parseEvidenceScaleSettingsId(row.id).shared).length,180);assert.equal(result.rows.filter(row=>parseEvidenceScaleSettingsId(row.id).shared).length,49);assert.equal(searchEvidenceScaleSettings('SIMULATED',catalog,{},40).shown,40);assert.equal(reads,0);
 const unknown={tracks:[{...source('one'),units:'unknown'},{...source('two'),units:'arbitrary units'}],readOnly:false,isCurrent:()=>true};assert.equal(prepareEvidenceSharedScaleSettings(unknown).length,0);
 const duplicate={tracks:[source('one'),{...source('one'),sourceVersion:'other'}],readOnly:false,isCurrent:()=>true};const rows=prepareEvidenceSharedScaleSettings(duplicate);assert.equal(rows.length,6);assert.ok(rows.every(row=>currentEvidenceScaleTarget(row.id,duplicate)===null));
});
test('actual workspace wrapper rejects shared source A-B-A event tail before React delivery',async()=>{
 const tracks=[source('one'),source('two')],initial=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'SIMULATED-shared',start:0,sequence:'ACGT'.repeat(10),source:'SIMULATED',tracks}});let work={id:'SIMULATED-shared-work',initial,state:initial,revision:0,events:[]},live=work,catalog,root;
 const owner={},referenceIntent={token:{},isCurrent:()=>true},append=(value,event)=>({...value,state:applyAction(value.state,event),events:[...value.events,event],revision:event.revision});
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 function View(){catalog=useWorkspaceEvidenceScaleSettings({owner,workspaceId:work.id,tracks,readOnly:false,work,historyIndex:null,referenceIntent,layout:'immersive',readWork:()=>live,readHistory:()=>null,isCurrent:()=>true}).catalog;return null;}
 try{const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});const render=()=>act(async()=>root.render(React.createElement(View)));await render();const old=catalog,id=prepareEvidenceSharedScaleSettings(old).find(row=>row.control==='minimum').id;assert.ok(currentEvidenceScaleTarget(id,old));
 live=append(work,{id:'source-B',revision:1,type:'track',payload:{...tracks[0],sourceVersion:'SIMULATED-B'}});live=append(live,{id:'source-A',revision:2,type:'track',payload:tracks[0]});assert.equal(currentEvidenceScaleTarget(id,old),null,'same final header cannot revive pre-ABA group capability');work=live;await render();assert.equal(currentEvidenceScaleTarget(id,catalog),null);const fresh=catalog,next=prepareEvidenceSharedScaleSettings(fresh)[0].id;assert.ok(currentEvidenceScaleTarget(next,fresh));live=append(work,{id:'view-only',revision:3,type:'view',payload:{center:12,span:24}});assert.ok(currentEvidenceScaleTarget(next,fresh),'harmless view receipt preserves shared authority');
 }finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});
test('ambiguous duplicate-ID shared members retain their distinct full-source qualification while dispatch stays denied',()=>{
 const one={...source('SIMULATED-duplicate'),hubUrl:'https://source.example.invalid/short'},two={...one,sourceVersion:'SIMULATED-other-version'},catalog={tracks:[one,two],readOnly:false,isCurrent:()=>true};
 const handlers={'settings.layers.signal-scale':()=>assert.fail('Duplicate membership cannot dispatch')},context={evidenceScaleSettingsCatalog:catalog};
 const rows=searchWorkspaceCommands('shared signal scale select SIMULATED-duplicate',context,handlers);assert.equal(rows.length,2);assert.ok(rows.every(row=>!row.enabled&&/ambiguous|Multiple/.test(row.disabledReason)));assert.ok(rows.every(row=>currentEvidenceScaleTarget(row.id,catalog)===null));
 assert.equal(new Set(rows.map(row=>row.label)).size,2,'disabled rows must still qualify each original full source, not substitute first same-ID member');
 assert.ok(rows.some(row=>row.sourcePresentation.fields.some(field=>field.label==='Source version'&&field.value==='SIMULATED-other-version')));
});
