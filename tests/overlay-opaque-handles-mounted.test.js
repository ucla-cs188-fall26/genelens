import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {hubSource} from '../server/genome.js';
import {initialState,applyAction} from '../shared/model.js';
import {useOverlaySettingsCatalog} from '../src/use-overlay-settings-catalog.js';
import {searchWorkspaceCommands,dispatchWorkspaceCommand} from '../shared/workspace-command-registry.js';
import {currentOverlayTarget,parseOverlaySettingsId} from '../shared/overlay-settings.js';
import {settingsDestinationPanel} from '../shared/workspace-settings-destinations.js';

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
 f.replace({...f.work,state:{...f.work.state,tracks:[{...f.track,hubUrl:f.track.hubUrl+'?changed=1'}]}});
 assert.equal(currentOverlayTarget(id,catalog),null,'full trailing metadata change revokes before render');await f.render();const replacement=f.catalog;assert.equal(currentOverlayTarget(id,replacement),null,'old handle never transfers to replacement claim');
 f.replace({...f.work,state:{...f.work.state,tracks:[f.track]}});await f.render();assert.equal(currentOverlayTarget(id,f.catalog),null,'source metadata ABA cannot revive an old handle');
 const freshId=searchWorkspaceCommands('SIMULATED long source',context(),handlers)[0].id;assert.notEqual(freshId,id);assert.ok(currentOverlayTarget(freshId,f.catalog));
 f.newOwner();await f.render();assert.equal(currentOverlayTarget(freshId,f.catalog),null,'owner replacement retires handle despite same source');
 const final=f.catalog,finalId=searchWorkspaceCommands('SIMULATED long source',context(),handlers)[0].id;await f.unmount();assert.equal(currentOverlayTarget(finalId,final),null);
}));
