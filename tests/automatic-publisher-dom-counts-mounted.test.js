// Reviewed controlled-only primer restriction and exact input projector extraction; original assertions unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {Object3D} from 'three';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createAutomaticPublisher} from '../shared/automatic-presentation.js';
import {createAutomaticProjectionReader} from '../shared/automatic-projection-reader.js';
import {AUTOMATIC_PRESENTATION_GATE as G,automaticGateCurrent} from '../shared/automatic-scene-gate.js';
import {useAutomaticDOMGate} from '../src/use-automatic-dom-gate.js';

// Source-pinned composed count oracle, not a transport/latency/GPU proof.
// Reviewed original projection's weak origin bookkeeping for admitted gene-plan
// continuity. Output/order/publisher notifications stay unchanged; this oracle
// does not certify funding of that new fixed origin metadata.
// Reviewed first-read track capture and data-descriptor-only origin metadata;
// original projection getter behavior and count oracles remain intact.
// Reviewed opt-in controlled publisher construction/publication. This test uses
// the unchanged legacy branch and retains every original notification/DOM count.
// Reviewed original overview metadata provenance and owned coverage derivation;
// publisher/automatic projection bodies and all DOM count assertions unchanged.
for(const [path,expected] of Object.entries({
 '../shared/automatic-presentation.js':'2cb9f713abfb260bde9e20d848f7ce51c0a30f14',
 '../shared/automatic-projection-reader.js':'d427ff90eb1912a907a7364a8aafc10a62c22efc',
 '../shared/automatic-scene-gate.js':'e9bb95a83a621f58b8939fffd4a0c958f90df317',
 '../src/use-automatic-dom-gate.js':'55a99a39a79f5c2801abfbe97345ebd82bf25dc9',
})){
 const body=Buffer.from((await readFile(new URL(path,import.meta.url),'utf8')).replace(/\r\n/g,'\n'));
 assert.equal(createHash('sha1').update(`blob ${body.length}\0`).update(body).digest('hex'),expected,`Review changed source before updating pin: ${path}`);
}
function countedElement(){
 const node=new Object3D(),counts={notifications:0,hidden:0,display:0,aria:0},attrs=new Map();let hidden=false;
 node.tagName='SPAN';node.disabled=false;node.style=new Proxy({display:'inline'},{set(target,key,value){if(key==='display')counts.display++;target[key]=value;return true;}});
 Object.defineProperty(node,'hidden',{get:()=>hidden,set:value=>{counts.hidden++;hidden=value;}});
 node.getAttribute=key=>attrs.get(key)??null;node.setAttribute=(key,value)=>{if(key==='aria-hidden')counts.aria++;attrs.set(key,String(value));};node.removeAttribute=key=>attrs.delete(key);
 return {node,counts,reset(){for(const key of Object.keys(counts))counts[key]=0;},track(gate){return {isCurrent:()=>gate.isCurrent(),subscribe:listener=>gate.subscribe(()=>{counts.notifications++;listener();})};}};
}

test('actual publisher and mounted DOM gates separate deduped clears from synchronous subscriber revocation across draft generations',async()=>{
 const previousAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let context={owner:'count-work',genome:'custom',chrom:'count-chrom',start:0,sequence:'ACGT',revision:'r1',domain:'project',historyIndex:null},presentation=null;
 const setters=[],queue=[],publisher=createAutomaticPublisher({readContext:()=>context,transition:apply=>queue.push(apply),setPresentation:update=>{setters.push(update);presentation=typeof update==='function'?update(presentation):update;}});
 const reader=createAutomaticProjectionReader(publisher),result=source=>({owner:source.owner,source:{...source},motifs:{hits:[{id:'count-motif',start:0,end:1}]}});
 const projectedGate=value=>{
  const state={...context,tracks:[],overlays:{}},output=reader({state,sourceData:state,historyIndex:null,draftPending:false,workspaceId:context.owner,analyses:[],evidenceTracks:[],hasEvidenceIntent:false},value);
  const track=output.tracks.find(track=>track.id==='automatic-motifs');assert.equal(track.features[0].id,'count-motif');assert.ok(track[G]);return track[G];
 };
 const first=result(context);publisher.publish(first,'ready');assert.equal(queue.length,1);assert.equal(setters.length,0);queue[0]();assert.equal(presentation,first);assert.equal(setters.length,1);
 const oldGate=projectedGate(first),subscribers=[countedElement(),countedElement()],canvas={width:10,height:10},root=createRoot(canvas);let closed=false;
 function Subscriber({entry,gate}){const ref=useAutomaticDOMGate(gate);return React.createElement('primitive',{object:entry.node,ref});}
 const mount=async gate=>{const gates=subscribers.map(entry=>entry.track(gate));await act(async()=>root.render(React.createElement(React.Fragment,null,...subscribers.map((entry,index)=>React.createElement(Subscriber,{key:index,entry,gate:gates[index]})))));};
 const assertCounts=expected=>{for(const entry of subscribers)assert.deepEqual(entry.counts,expected);};
 const hidden=()=>{for(const {node} of subscribers){assert.equal(node.hidden,true);assert.equal(node.style.display,'none');assert.equal(node.getAttribute('aria-hidden'),'true');}};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
  await mount(oldGate);assert.equal(publisher.sceneDiagnostics().subscribers,2);assertCounts({notifications:0,hidden:2,display:2,aria:2});for(const entry of subscribers){assert.equal(entry.node.hidden,false);entry.reset();}
  const authoritative=context,draft1={...context,sequence:'TCGT',revision:'draft1'},draft2={...context,sequence:'TAGT',revision:'draft2'};
  assert.equal(publisher.invalidateDraft(draft1),true);
  // No React act/flush/transition between invalidation and these checks: old
  // mounted capabilities and both native host nodes must already be revoked.
  assert.equal(automaticGateCurrent(oldGate),false);hidden();assertCounts({notifications:1,hidden:1,display:1,aria:1});assert.equal(setters.length,2);assert.equal(setters[1],null);assert.equal(queue.length,1);assert.equal(presentation,null);assert.equal(context,authoritative);
  assert.equal(publisher.invalidateDraft(draft2),true);assert.equal(automaticGateCurrent(oldGate),false);hidden();assertCounts({notifications:2,hidden:2,display:2,aria:2});assert.equal(setters.length,2,'second draft deduplicates only literal presentation clear, not safety notifications');assert.equal(queue.length,1);assert.equal(context,authoritative);assert.equal(publisher.getLatest(context.owner),first);
  // ACK-shaped changed committed source, not a simulated transport ACK and not
  // a same-DNA model event. New ready publication resets clear deduplication.
  context={...context,sequence:'TAGT',revision:'r2'};const second=result(context);publisher.publish(second,'ready');assert.equal(queue.length,2);assert.equal(setters.length,2);assert.equal(automaticGateCurrent(oldGate),false);hidden();assertCounts({notifications:3,hidden:3,display:3,aria:3});
  queue[1]();assert.equal(presentation,second);assert.equal(setters.length,3);
  const newGate=projectedGate(second);assert.notEqual(newGate,oldGate);assert.equal(automaticGateCurrent(newGate),true);assert.equal(automaticGateCurrent(oldGate),false);
  await mount(newGate);assert.equal(publisher.sceneDiagnostics().subscribers,2);for(const entry of subscribers){assert.equal(entry.node.hidden,false);assert.equal(entry.node.style.display,'inline');entry.reset();}
  assert.equal(publisher.invalidateDraft({...context,sequence:'TAAT',revision:'draft3'}),true);assert.equal(automaticGateCurrent(newGate),false);assert.equal(automaticGateCurrent(oldGate),false);hidden();assertCounts({notifications:1,hidden:1,display:1,aria:1});assert.equal(setters.length,4);assert.equal(setters[3],null);assert.equal(queue.length,2);assert.equal(presentation,null);assert.equal(publisher.getLatest(context.owner),second);
  await act(async()=>root.unmount());closed=true;assert.equal(publisher.sceneDiagnostics().subscribers,0);for(const entry of subscribers){assert.equal(entry.node.hidden,false);entry.reset();}
  publisher.invalidateDraft({...context,sequence:'TATT',revision:'after-unmount'});assertCounts({notifications:0,hidden:0,display:0,aria:0});assert.equal(setters.length,4);
 }finally{if(!closed)await act(async()=>root.unmount());if(previousAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previousAct;}
});
