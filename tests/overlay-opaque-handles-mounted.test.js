import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {hubSource} from '../server/genome.js';
import {initialState,applyAction} from '../shared/model.js';
import {useOverlaySettingsCatalog} from '../src/use-overlay-settings-catalog.js';
import {searchWorkspaceCommands,dispatchWorkspaceCommand} from '../shared/workspace-command-registry.js';
import {currentOverlayTarget,parseOverlaySettingsId,overlaySettingsSnapshot,bindOverlaySettingsHandles} from '../shared/overlay-settings.js';
import {settingsDestinationPanel} from '../shared/workspace-settings-destinations.js';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {createActionStatus} from '../shared/action-status.js';

async function mounted(length,run){
 const hubUrl=hubSource('https://signal.example.invalid/'+ 'a'.repeat(length)+'/hub.txt').hubUrl;
 assert.ok(hubUrl.length>1024,'actual public hub validator accepts this full URL');
 const track={id:'SIMULATED-long-source',label:'SIMULATED long source',kind:'signal',source:'UCSC',assembly:'hg38',catalogId:'SIMULATED-provider',sourceTrack:'SIMULATED-provider',sourceVersion:'SIMULATED-v1',hubUrl,features:[]};
 const initial=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-construct',source:'SIMULATED',start:0,sequence:'ACGT'.repeat(24),tracks:[]}}),state=applyAction(initial,{id:'source',type:'track',payload:track});
 let work={id:'SIMULATED-handle-work',initial:structuredClone(state),state,revision:0,events:[]},owner={},current,enabled=true,root;
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const View=()=>{current=useOverlaySettingsCatalog({owner,workspaceId:work.id,documentState:work.state,work,historyIndex:null,readCurrent:()=>({work,historyIndex:null}),isCurrent:()=>enabled}).catalog;return null;};
 try{const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});const render=()=>act(async()=>root.render(React.createElement(View)));await render();
  await run({get catalog(){return current;},get work(){return work;},track,render,replace:value=>{work=value;},newOwner:()=>{owner={};},retire:()=>{enabled=false;},unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}

for(const length of [1500,9000])test(`producer-valid hub URL ${length} characters keeps a bounded exact destination with full source authority`,()=>mounted(length,async f=>{
 const before=structuredClone(f.work),catalog=f.catalog,calls=[],handlers={'settings.layers.overlay':metadata=>calls.push(metadata.command.id)},ownerToken={},context=()=>({ownerToken,overlaySettingsCatalog:f.catalog});
 assert.equal(catalog.isCurrent(),true);assert.equal(f.work.state.tracks[0].hubUrl,f.track.hubUrl);assert.equal(f.work.state.overlays[f.track.id],true);
 const rows=searchWorkspaceCommands('SIMULATED long source',context(),handlers);assert.equal(rows.length,1,'valid saved source must have one exact command');
 assert.equal(rows[0].enabled,true,'valid long metadata is not malformed or unavailable');
 const id=rows[0].id;assert.ok(id.length<512,'opaque route is bounded independently of URL length');assert.ok(!id.includes('example.invalid'),'route is not truncated source text');assert.ok(parseOverlaySettingsId(id));assert.equal(settingsDestinationPanel(id),'collection');
 assert.equal(currentOverlayTarget(id,catalog)?.track,f.work.state.tracks[0]);assert.equal(currentOverlayTarget(id,catalog)?.role[1].hubUrl,f.track.hubUrl,'full original metadata remains authority');
 assert.deepEqual(calls,[]);assert.deepEqual(f.work,before);assert.equal(dispatchWorkspaceCommand(id,{readContext:context,readHandlers:()=>handlers,expectedOwner:ownerToken}).executed,true);assert.deepEqual(calls,[id]);assert.deepEqual(f.work,before);
 assert.equal(currentOverlayTarget(id,{...catalog}),null,'copying fields does not copy opaque owner capability');
 assert.equal(currentOverlayTarget(id+'x',catalog),null);
 await f.render();assert.equal(f.catalog,catalog,'harmless rerender preserves exact handle');
 const view={id:'harmless-view',type:'view',payload:{center:40,span:40},revision:1};f.replace({...f.work,state:applyAction(f.work.state,view),events:[view],revision:1});assert.equal(catalog.isCurrent(),true);await f.render();assert.equal(f.catalog,catalog,'harmless acknowledged view keeps long-source route');assert.ok(currentOverlayTarget(id,catalog));
 f.replace({...f.work,state:{...f.work.state,tracks:[{...f.track,hubUrl:f.track.hubUrl+'?changed=1'}]}});
 assert.equal(currentOverlayTarget(id,catalog),null,'full trailing metadata change revokes before render');await f.render();const replacement=f.catalog;assert.equal(currentOverlayTarget(id,replacement),null,'old handle never transfers to replacement claim');
 f.replace({...f.work,state:{...f.work.state,tracks:[f.track]}});await f.render();assert.equal(currentOverlayTarget(id,f.catalog),null,'source metadata ABA cannot revive an old handle');
 const freshId=searchWorkspaceCommands('SIMULATED long source',context(),handlers)[0].id;assert.notEqual(freshId,id);assert.ok(currentOverlayTarget(freshId,f.catalog));
 f.newOwner();await f.render();assert.equal(currentOverlayTarget(freshId,f.catalog),null,'owner replacement retires handle despite same source');
 const final=f.catalog,finalId=searchWorkspaceCommands('SIMULATED long source',context(),handlers)[0].id;await f.unmount();assert.equal(currentOverlayTarget(finalId,final),null);
}));

test('opaque scope counters prevent handle transfer even when UUID entropy repeats',()=>{
 const state={tracks:[{id:'SIMULATED-long',label:'SIMULATED',source:'UCSC',assembly:'hg38',hubUrl:'https://example.invalid/'+'x'.repeat(1500),catalogId:'SIMULATED',sourceVersion:'SIMULATED'}],overlays:{'SIMULATED-long':true}},snapshot=overlaySettingsSnapshot('SIMULATED',state),first={workspaceId:'SIMULATED',state,isCurrent:()=>true},second={...first};
 const descriptor=Object.getOwnPropertyDescriptor(globalThis.crypto,'randomUUID');
 Object.defineProperty(globalThis.crypto,'randomUUID',{configurable:true,value:()=> '00000000-0000-4000-8000-000000000000'});
 try{const one=bindOverlaySettingsHandles(first,snapshot)[0],two=bindOverlaySettingsHandles(second,snapshot)[0];assert.notEqual(one.id,two.id);assert.ok(currentOverlayTarget(one.id,first));assert.equal(currentOverlayTarget(one.id,second),null);assert.equal(currentOverlayTarget(two.id,first),null);assert.throws(()=>bindOverlaySettingsHandles(first,snapshot),/already belong/);}
 finally{if(descriptor)Object.defineProperty(globalThis.crypto,'randomUUID',descriptor);else delete globalThis.crypto.randomUUID;}
});

test('actual original Collection button uses the long-source handle without changing its action',()=>mounted(1500,async f=>{
 const calls=[],catalog=f.catalog,row=catalog.rows.find(row=>row.key===f.track.id),before=structuredClone(f.work);
 assert.ok(row.id);assert.equal(row.unavailableReason,'');
 await mountedChrome('WorkspaceCollectionSidebar',{open:true,layout:'immersive',workspaceId:f.work.id,workspaceName:'SIMULATED long source',workspaces:[],assembly:'custom',organisms:[],referenceSequences:[],referenceDisabled:true,overlays:f.work.state.overlays,tracks:f.work.state.tracks,overlaySettingsSnapshot:catalog,evidenceTracks:[],online:true,actionStatus:createActionStatus(()=>({workspaceId:f.work.id,userId:'SIMULATED'})),statusIdentity:{workspaceId:f.work.id,userId:'SIMULATED'},viewDirty:{current:false},onToggleOverlay:(...args)=>calls.push(args)},async({all})=>{
  const matches=all.filter(node=>node.type==='button'&&node.props['data-settings-control']===row.id);assert.equal(matches.length,1);const button=matches[0];assert.equal(button.props.className,'layer-toggle');assert.equal(button.props['aria-pressed'],true);assert.deepEqual(calls,[]);assert.deepEqual(f.work,before);
  await act(async()=>button.props.onClick());assert.deepEqual(calls,[[f.track.id,true]]);assert.deepEqual(f.work,before,'original action recorder does not mutate source on arrival');
 });
}));

test('long source handles preserve40-row bounds, full tail identity, no feature reads and receipt ABA retirement',()=>mounted(1500,async f=>{
 let reads=0;const sources=Array.from({length:45},(_,index)=>{const source={...f.track,id:'SIMULATED-long-'+index,hubUrl:f.track.hubUrl+'?tail='+index};Object.defineProperty(source,'features',{get(){reads++;throw Error('Do not inspect scientific bodies');}});return source;});
 f.replace({...f.work,state:{...f.work.state,tracks:sources,overlays:Object.fromEntries(sources.map(row=>[row.id,true]))}});await f.render();
 const catalog=f.catalog,handlers={'settings.layers.overlay':()=>assert.fail('Discovery cannot invoke')},rows=searchWorkspaceCommands('SIMULATED long source',{overlaySettingsCatalog:catalog},handlers);assert.equal(rows.length,40);assert.deepEqual(rows.overlaySummary,{matching:45,shown:40});assert.equal(reads,0);assert.ok(rows.every(row=>row.label.length<1800));assert.equal(new Set(rows.map(row=>row.id)).size,40);
 const last=catalog.rows.find(row=>row.key===sources[44].id);assert.ok(currentOverlayTarget(last.id,catalog));assert.equal(currentOverlayTarget(last.id,catalog).role[1].hubUrl,sources[44].hubUrl);
 assert.equal(currentOverlayTarget(rows[0].id,catalog).role[1].hubUrl,sources[0].hubUrl);assert.notEqual(rows[0].id,rows[1].id);
 const changed={...f.track,id:sources[0].id,hubUrl:sources[0].hubUrl+'#changed'},events=[{id:'different-tail',type:'track',payload:changed,revision:1},{id:'original-tail',type:'track',payload:sources[0],revision:2}];
 f.replace({...f.work,revision:2,events});assert.equal(catalog.isCurrent(),false,'same final full metadata cannot erase receipt ABA');assert.equal(currentOverlayTarget(last.id,catalog),null);await f.render();assert.equal(currentOverlayTarget(last.id,f.catalog),null,'old opaque route cannot transfer to new event epoch');assert.equal(reads,0);
}));
