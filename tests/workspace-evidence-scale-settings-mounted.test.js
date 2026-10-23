import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {initialState,applyAction} from '../shared/model.js';
import {useWorkspaceEvidenceScaleSettings} from '../src/use-workspace-evidence-scale-settings.js';
import {currentEvidenceScaleTarget,evidenceScaleSourcePresentationKey} from '../shared/evidence-scale-settings.js';
import {createScientificDestinationFocus} from '../shared/scientific-destination-focus.js';
import {settingsDestinationPanel} from '../shared/workspace-settings-destinations.js';
const source=id=>({id,label:'SIMULATED signal '+id,type:'bigWig',source:'UCSC',assembly:'hg38',catalogId:'SIMULATED-provider-'+id,sourceVersion:'SIMULATED-v1',hubUrl:'https://signal.example.invalid/'+id,features:[],units:'SIMULATED units',scaleLock:[-2,4]});
async function mounted(run){
 const state=[source('one'),source('two')].reduce((state,track)=>applyAction(state,{type:'track',payload:track}),applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'SIMULATED',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}}));
 let liveWork={id:'SIMULATED-work',initial:structuredClone(state),state,revision:0,events:[]},liveHistory=null,outer=true,reference=true,props={owner:{},workspaceId:liveWork.id,work:liveWork,historyIndex:null,referenceIntent:{token:{},isCurrent:()=>reference},layout:'studio',readOnly:false,tracks:state.tracks},current,root;
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 function View(){current=useWorkspaceEvidenceScaleSettings({...props,readWork:()=>liveWork,readHistory:()=>liveHistory,isCurrent:()=>outer}).catalog;return null;}
 const append=(type,payload,id='receipt-'+(liveWork.revision+1))=>{const event={id,type,payload,revision:liveWork.revision+1};liveWork={...liveWork,state:applyAction(liveWork.state,event),events:[...liveWork.events,event],revision:event.revision};return liveWork;};
 try{const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});const render=async(patch={})=>{props={...props,...patch};await act(async()=>root.render(React.createElement(View)));};await render();
  await run({get catalog(){return current;},get work(){return liveWork;},get props(){return props;},render,append,replaceWork:work=>{liveWork=work;},history:value=>{liveHistory=value;},outer:value=>{outer=value;},reference:value=>{reference=value;},unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
test('wrapper authorizes actual fetched presentation tracks distinct from saved canonical track IDs',()=>mounted(async f=>{
 const fetched=source('FETCHED-only');await f.render({tracks:[fetched]});assert.equal(f.catalog.isCurrent(),true);assert.ok(f.catalog.rows.every(row=>row.track.id===fetched.id));assert.ok(currentEvidenceScaleTarget(f.catalog.rows[0].id,f.catalog));assert.equal(f.work.state.tracks.some(track=>track.id===fetched.id),false);
}));
test('same-source scale-only first-source ACK reorders model rows but preserves handles and per-source presentation',()=>mounted(async f=>{
 const old=f.catalog,row=old.rows.find(row=>row.track.id==='one'&&row.control==='maximum'),key=evidenceScaleSourcePresentationKey(old,f.props.tracks[0]);
 const work=f.append('track',{...f.work.state.tracks[0],scaleLock:[-3.25,7.5],features:[{id:'new',start:1,end:2,value:0}]});assert.deepEqual(work.state.tracks.map(track=>track.id),['two','one']);
 assert.equal(old.isCurrent(),true,'same full source header and enabled intent must preserve pending arrival');await f.render({work,tracks:work.state.tracks});assert.equal(f.catalog,old,'row order and scale values are not a source lifetime');assert.ok(currentEvidenceScaleTarget(row.id,f.catalog));assert.equal(evidenceScaleSourcePresentationKey(f.catalog,work.state.tracks[1]),key);
}));
test('a real JSON-shaped workspace ACK does not turn equal decoded initial data into a new source',()=>mounted(async f=>{
 const old=f.catalog,id=old.rows.find(row=>row.track.id==='one').id;f.append('track',{...f.work.state.tracks[0],scaleLock:[-3,7]});const decoded=JSON.parse(JSON.stringify(f.work));assert.notEqual(decoded.initial,f.work.initial);f.replaceWork(decoded);assert.equal(old.isCurrent(),true,'API JSON decoding changes object identity, not canonical source');await f.render({work:decoded,tracks:decoded.state.tracks});assert.equal(f.catalog,old);assert.ok(currentEvidenceScaleTarget(id,old));
}));
test('source receipt A-to-B-to-A retires before rerender even when final canonical headers are equal',()=>mounted(async f=>{
 const old=f.catalog,id=old.rows[0].id,original=f.work.state.tracks[0];f.append('track',{...original,sourceVersion:'SIMULATED-v2'});f.append('track',original);assert.equal(old.isCurrent(),false);assert.equal(currentEvidenceScaleTarget(id,old),null);await f.render({work:f.work,tracks:f.work.state.tracks});assert.equal(currentEvidenceScaleTarget(id,f.catalog),null);assert.equal(f.catalog.isCurrent(),true);
}));
test('view/selection ACK and feature-only presentation refresh preserve current authority',()=>mounted(async f=>{
 const old=f.catalog,id=old.rows[0].id;f.append('view',{center:30,span:50});f.append('selection',{start:1,end:3});assert.equal(old.isCurrent(),true);await f.render({work:f.work,tracks:f.props.tracks.map(track=>({...track,features:[{id:'view-only',start:1,end:2,value:0}]}))});assert.equal(f.catalog,old);assert.ok(currentEvidenceScaleTarget(id,f.catalog));
}));
test('browse, malformed prefixes and foreign work revoke pending handles before rerender',()=>mounted(async f=>{
 let old=f.catalog,id=old.rows[0].id;f.append('browse',{genome:'hg38',chrom:'chr2',start:100,end:200});assert.equal(old.isCurrent(),false);await f.render({work:f.work});assert.equal(currentEvidenceScaleTarget(id,f.catalog),null);
 old=f.catalog;f.replaceWork({...f.work,events:[]});assert.equal(old.isCurrent(),false);f.replaceWork({...f.props.work,id:'FOREIGN'});assert.equal(old.isCurrent(),false);
}));
test('outer actor/reference/history/permission retirement and unmount cannot revive old handles',()=>mounted(async f=>{
 let old=f.catalog,id=old.rows[0].id;f.outer(false);assert.equal(old.isCurrent(),false);await f.render({owner:{}});f.outer(true);await f.render();assert.equal(currentEvidenceScaleTarget(id,f.catalog),null);
 old=f.catalog;id=old.rows[0].id;f.reference(false);assert.equal(old.isCurrent(),false);await f.render({referenceIntent:{token:{},isCurrent:()=>true}});assert.equal(currentEvidenceScaleTarget(id,f.catalog),null);
 old=f.catalog;f.history(0);assert.equal(old.isCurrent(),false);await f.render({historyIndex:0,readOnly:true});assert.equal(old.isCurrent(),false);assert.equal(f.catalog.isCurrent(),true);assert.equal(currentEvidenceScaleTarget(f.catalog.rows[0].id,f.catalog),null);old=f.catalog;await f.unmount();assert.equal(old.isCurrent(),false);
}));
test('real pending focus controller survives scale-only ACK reorder but retires a source ABA request',()=>mounted(async f=>{
 const controller=createScientificDestinationFocus({destinationPanel:settingsDestinationPanel}),old=f.catalog,id=old.rows.find(row=>row.track.id==='one'&&row.control==='maximum').id,scope={},focuses=[],field={isConnected:true,focus(){focuses.push(this);}};
 controller.begin({scope,panel:'collection',request:{id,token:{},isCurrent:()=>!!currentEvidenceScaleTarget(id,old)}});assert.equal(controller.focus(scope,id,field,null,{ready:false}),false);assert.deepEqual(focuses,[]);
 f.append('track',{...f.work.state.tracks[0],scaleLock:[-3.25,7.5]});const decoded=JSON.parse(JSON.stringify(f.work));f.replaceWork(decoded);assert.equal(controller.pending(scope,id),true);await f.render({work:decoded,tracks:decoded.state.tracks});assert.equal(controller.focus(scope,id,field,null,{ready:true}),true);assert.equal(focuses.length,1);
 const next=f.catalog,nextId=next.rows[0].id,original=f.work.state.tracks.find(track=>track.id==='one');controller.begin({scope,panel:'collection',request:{id:nextId,token:{},isCurrent:()=>!!currentEvidenceScaleTarget(nextId,next)}});assert.equal(controller.focus(scope,nextId,field,null,{ready:false}),false);f.append('track',{...original,sourceVersion:'OTHER'});f.append('track',original);assert.equal(controller.pending(scope,nextId),false);assert.equal(controller.focus(scope,nextId,field,null,{ready:true}),false);assert.equal(focuses.length,1);
}));
