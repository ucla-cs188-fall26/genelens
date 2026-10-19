import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {Object3D} from 'three';
import {readFile} from 'node:fs/promises';
import {createAutomaticPublisher,projectEvidenceData,captureAutomaticEvidence} from '../shared/automatic-presentation.js';
import {createAutomaticProjectionReader} from '../shared/automatic-projection-reader.js';
import {AUTOMATIC_PRESENTATION_GATE as G,automaticGateCurrent,bindAutomaticSceneGate,guardAutomaticRaycast} from '../shared/automatic-scene-gate.js';
import {useAutomaticDOMGate} from '../src/use-automatic-dom-gate.js';
function fixture(){
 let context={owner:'A',historyIndex:null,domain:'project',genome:'custom',chrom:'x',start:0,sequence:'ACGT',revision:'r1'};
 const result={owner:'A',source:{...context},motifs:{hits:[{id:'m',start:0,end:1}]},guides:{candidates:[{id:'g',start:1,end:3}]}};
 const state={...context,tracks:[]},projection={state,sourceData:state,workspaceId:'A',historyIndex:null,draftPending:false,analyses:[],evidenceTracks:[],hasEvidenceIntent:false};
 let presentation=null;const publisher=createAutomaticPublisher({readContext:()=>context,setPresentation:update=>{presentation=typeof update==='function'?update(presentation):update;},transition:fn=>fn()});
 const read=createAutomaticProjectionReader(publisher);publisher.publish(result,'ready');
 return {publisher,result,projection,read,setContext:next=>{context=next;},get context(){return context;},get presentation(){return presentation;}};
}
function element(tagName='SPAN'){const attrs=new Map();return {tagName,hidden:false,disabled:false,style:{display:'inline'},setAttribute:(k,v)=>attrs.set(k,v),getAttribute:k=>attrs.get(k)??null,removeAttribute:k=>attrs.delete(k)};}
test('scene eligibility fails closed for absent publication or missing identity/layer',()=>{
 const f=fixture();
 assert.equal(f.publisher.isSceneLayerActive('A',f.result.source,'guides',f.result.guides),true);
 for(const args of [[undefined,undefined,'guides',undefined],['A',f.result.source,'primers',undefined],['A',undefined,'guides',f.result.guides],[undefined,f.result.source,'guides',f.result.guides],['A',f.result.source,'source',f.result.source]])assert.equal(f.publisher.isSceneLayerActive(...args),false);
 f.publisher.publish(null,'pending');assert.equal(f.publisher.isSceneLayerActive(undefined,undefined,'guides',undefined),false);
});
test('explicit mounted capability survives spreads, not JSON/clone/archive or imported ID collisions',()=>{
 const f=fixture(),data=f.read(f.projection,f.result),track=data.tracks[0];assert.ok(track[G]);assert.equal({...track}[G],track[G]);assert.equal(f.read({...f.projection},{...f.result}).tracks[0][G],track[G]);
 assert.equal(structuredClone(track)[G],undefined);assert.equal(JSON.stringify(track),JSON.stringify(projectEvidenceData(f.projection,f.result).tracks[0]));
 const imported={id:track.id,automaticPresentationGate:{isCurrent:false},features:[]},context={...f.projection,sourceData:{...f.projection.sourceData,tracks:[imported]}};
 const output=f.read(context,null);assert.equal(output.tracks[0],imported);assert.equal(output.tracks[0][G],undefined);
 const archive=captureAutomaticEvidence(f.publisher,'A',f.projection,{wideTrackView:false,state:f.projection.state});assert.ok(archive.automatic);assert.doesNotThrow(()=>structuredClone(archive));assert.equal(archive.evidence.tracks[0][G],undefined);
});
test('publisher invalidation immediately hides geometry/DOM and blocks raycasts; historical active contract unchanged',()=>{
 const f=fixture(),tracks=f.read(f.projection,f.result).tracks,gate=tracks[0][G],object={visible:true},dom=element(),option=element('OPTION');let rays=0;
 const cleanup=bindAutomaticSceneGate(gate,{object,elements:[dom,option]}),raycast=guardAutomaticRaycast(gate,()=>rays++);
 raycast.call(object,null,[]);assert.equal(rays,1);
 f.publisher.invalidateDraft({...f.context,sequence:'TCGT',revision:'draft'});
 assert.equal(f.publisher.getLatest('A'),f.result);assert.equal(f.publisher.getActive('A'),f.result);assert.equal(object.visible,false);assert.equal(dom.style.display,'none');assert.equal(option.disabled,true);raycast.call(object,null,[]);assert.equal(rays,1);
 f.publisher.publish({...f.result,source:{...f.result.source}},'ready');assert.equal(object.visible,false,'new source object cannot reactivate old identity');
 f.publisher.publish(f.result,'ready');assert.equal(object.visible,true);assert.equal(dom.style.display,'inline');
 f.publisher.publish({...f.result,guides:undefined},'pending');assert.equal(object.visible,true,'retained exact motif remains active');assert.equal(automaticGateCurrent(tracks[1][G]),false);
 f.setContext({...f.context,historyIndex:0});f.publisher.reconcileContext();assert.equal(object.visible,false);f.setContext({...f.context,historyIndex:null});assert.equal(automaticGateCurrent(gate),false,'context restoration alone does not reactivate');
 cleanup();cleanup();assert.equal(object.visible,true);assert.equal(dom.hidden,false);assert.equal(dom.getAttribute('aria-hidden'),null);assert.equal(option.disabled,false);
});
test('cleanup/rebind restores ungated reused nodes and listener failures/reentrancy cannot corrupt newer publications',()=>{
 const f=fixture(),gate=f.read(f.projection,f.result).tracks[0][G],dom=element(),object={visible:true};
 const cleanup=bindAutomaticSceneGate(gate,{object,elements:[dom]});f.publisher.publish(null,'pending');assert.equal(dom.hidden,true);cleanup();bindAutomaticSceneGate(null,{object,elements:[dom]});assert.equal(dom.hidden,false);assert.equal(object.visible,true);
 const stopBad=f.publisher.subscribeScene(()=>{throw new Error('bad presentation listener');});let invoked=0;const stop=f.publisher.subscribeScene(()=>{invoked++;});
 assert.doesNotThrow(()=>f.publisher.publish(f.result,'ready'));assert.equal(invoked,1);stopBad();stop();
 let once=true;const newer={...f.result,motifs:{hits:[]}};const off=f.publisher.subscribeScene(()=>{if(once){once=false;f.publisher.publish(newer,'ready');}});
 f.publisher.invalidateDraft({...f.context,sequence:'AAAA',revision:'draft2'});assert.equal(f.publisher.getLatest('A'),newer);assert.equal(f.presentation,newer);off();
});
test('React callback ref gate handles late portal-like mount, replacement and ref cleanup',async()=>{
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const f=fixture(),gate=f.read(f.projection,f.result).tracks[0][G],node=Object.assign(new Object3D(),element()),canvas={width:10,height:10},root=createRoot(canvas);let subscriptions=0;
 const tracked={isCurrent:gate.isCurrent,subscribe:fn=>{subscriptions++;const off=gate.subscribe(fn);return()=>{subscriptions--;off();};}};
 function PortalNode({gate}){const ref=useAutomaticDOMGate(gate);return React.createElement('primitive',{object:node,ref});}
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
  f.publisher.publish(null,'pending');await act(async()=>root.render(React.createElement(PortalNode,{gate:tracked})));assert.equal(node.hidden,true);assert.equal(subscriptions,1);
  await act(async()=>root.render(React.createElement(PortalNode,{gate:null})));assert.equal(node.hidden,false);assert.equal(subscriptions,0);
  await act(async()=>root.render(React.createElement(PortalNode,{gate:tracked})));assert.equal(node.hidden,true);assert.equal(subscriptions,1);
 }finally{await act(async()=>root.unmount());}assert.equal(subscriptions,0);
});
test('production delayed hover callback rejects a previously queued automatic feature without clearing another hover',async()=>{
 const source=await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8'),line=source.split('\n').find(line=>line.includes('const delayedHover=useCallback('));assert.ok(line);
 const timers=new Map(),calls=[],hoverTimer={current:null};let serial=0;
 const create=new Function('useCallback','clearTimeout','setTimeout','hoverTimer','props','automaticGateCurrent','AUTOMATIC_PRESENTATION_GATE','hoverOwnerRef','hoverOwner',line+'\nreturn delayedHover;');
 const owner={},hover=create(fn=>fn,id=>timers.delete(id),fn=>{timers.set(++serial,fn);return serial;},hoverTimer,{onHover:feature=>calls.push(feature)},automaticGateCurrent,G,{current:owner},owner);
 const f=fixture(),gate=f.read(f.projection,f.result).tracks[0][G],old={id:'old',[G]:gate};
 hover(old);const queued=timers.get(hoverTimer.current);f.publisher.publish(null,'pending');queued();assert.deepEqual(calls,[]);
 const measured={id:'measured'};hover(measured);timers.get(hoverTimer.current)();assert.deepEqual(calls,[measured]);queued();assert.deepEqual(calls,[measured]);
});
