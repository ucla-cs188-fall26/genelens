import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {EvidencePinProvider} from '../src/evidence-pin-context.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act,useCallback,useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from '@react-three/fiber';
import {broadSceneFeaturePosition,sceneChromosomeLayout} from '../shared/scene-chromosome-layout.js';
import {cardPlacementKey} from '../shared/layout-preferences.js';
import {automaticGateCurrent} from '../shared/automatic-scene-gate.js';
import {localXAtCoordinate} from '../src/scene-targets.js';
import {savedAnnotationCard} from '../src/saved-annotation-card.js';
const source=await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8');
function attribute(scope,name){const scopeStart=source.indexOf(scope),token=name+'={',start=source.indexOf(token,scopeStart);assert.ok(scopeStart>=0&&start>scopeStart);let depth=1,quote=null,index=start+token.length;const first=index;for(;index<source.length;index++){const c=source[index];if(quote){if(c==='\\'){index++;continue;}if(c===quote)quote=null;continue;}if(['"',"'",'`'].includes(c)){quote=c;continue;}if(c==='{')depth++;if(c==='}'&&!--depth)break;}assert.equal(depth,0);return source.slice(first,index);}
const begin=source.indexOf('export default function GenomeScene(props) {'),end=source.indexOf('  return endPhaseRender(phaseRender,lost ?',begin);assert.ok(begin>=0&&end>begin);
const selectedPosition=attribute('{record&&<SceneRecordCard','position'),close=attribute('{record&&<SceneRecordCard','onClose'),pinnedPosition=attribute('{comparisons.slice(0,2)','position'),available=attribute('{comparisons.slice(0,2)','anchorAvailable');
let inspection;
// Mount the actual controller hooks/handlers and evaluate the actual card
// consumer expressions. Canvas/portal rendering is excluded, not simulated as
// native visual proof. Re-extraction follows the eventual production repair.
const body=source.slice(begin,end).replace('export default function GenomeScene','return function GenomeScene');
const GenomeScene=Function('declaredSourceVersion','EvidencePinProvider','useState','useRef','useLayoutEffect','useCallback','useMemo','useInsertionEffect','savedAnnotationCard','beginPhaseRender','useCommitDiagnostic','cardPlacementKey','automaticGateCurrent','broadSceneFeaturePosition','sceneChromosomeLayout','localXAtCoordinate','publish',body+`\n publish({record,selectFeature,pinRecord,close:${close},selectedPosition:record?(${selectedPosition}):null,pins:comparisons.map(item=>({...item,location:(${pinnedPosition}),available:(${available}),placement:cardPlacementProps(item.record,{genome:item.assembly,chrom:item.chrom}).placement}))});return null;};`)(declaredSourceVersion,EvidencePinProvider,useState,useRef,useLayoutEffect,useCallback,useMemo,useInsertionEffect,savedAnnotationCard,()=>null,()=>{},cardPlacementKey,automaticGateCurrent,broadSceneFeaturePosition,sceneChromosomeLayout,localXAtCoordinate,value=>{inspection=value;});
async function fixture(){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:20,height:20},root=createRoot(canvas);let closed=false;
 let props={workspaceId:'w',userId:'u',isLive:true,state:{genome:'custom',chrom:'local',start:100,sequence:'A'.repeat(20),sequenceRevision:{id:'revision'},overlays:{}},view:{center:110,span:20,pinnedCards:[],cardPositions:{}},sceneLevel:'chromosome',layout:'studio',strand:'+',chromosomes:[],data:{tracks:[]},onSelect(){},onHover(){},onPinnedCardsChange(){}};
 const close=async()=>{if(closed)return;closed=true;try{await act(async()=>root.unmount());}finally{if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(GenomeScene,props)));};
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});}catch(error){try{await close();}catch(cleanup){throw new AggregateError([error,cleanup]);}throw error;}
 return {render,close,get current(){return inspection;},get props(){return props;}};
}
const feature={id:'record',name:'Working gene',genome:'custom',chrom:'local',start:102,end:108};

test('same-level picked world point survives layout/camera changes, but same selected object reprojects across LOD',async()=>{
 const f=await fixture();try{await act(async()=>f.current.selectFeature(feature,{world:[-5,2,.9]}));await f.render({selectedFeature:feature});assert.deepEqual(f.current.selectedPosition,[-5,2,.9]);await f.render({layout:'immersive',view:{...f.props.view,camera:{position:[1,2,30],target:[0,0,0]}}});assert.deepEqual(f.current.selectedPosition,[-5,2,.9]);await f.render({sceneLevel:'genome'});assert.deepEqual(f.current.selectedPosition,broadSceneFeaturePosition(feature,f.props.state,[],'genome'));await f.render({sceneLevel:'sequence'});assert.deepEqual(f.current.selectedPosition,[localXAtCoordinate(105,f.props.view),0,0]);await f.render({sceneLevel:'chromosome'});assert.deepEqual(f.current.selectedPosition,broadSceneFeaturePosition(feature,f.props.state,[],'chromosome'));}
 finally{await f.close();}
});

test('pinned biological anchor reprojects while manual screen placement and foreign-source unavailability remain independent',async()=>{
 const f=await fixture();try{await act(async()=>f.current.selectFeature(feature,{world:[-5,2,.9]}));await f.render({selectedFeature:feature});await act(async()=>f.current.pinRecord(feature));assert.equal(f.current.record,null);const pinned=f.current.pins[0],key=cardPlacementKey('w',feature,{genome:'custom',chrom:'local'}),manual={x:.2,y:.3};await f.render({sceneLevel:'genome',view:{...f.props.view,pinnedCards:f.current.pins.map(({location,available,placement,...item})=>item),cardPositions:{[key]:manual}}});assert.equal(f.current.record,null,'LOD must not reopen the explicitly pinned selected record');assert.deepEqual(f.current.pins[0].location,broadSceneFeaturePosition(feature,f.props.state,[],'genome'));assert.equal(f.current.pins[0].placement,manual);assert.equal(f.current.pins[0].available,true);assert.equal(f.current.pins[0].record,pinned.record);await f.render({state:{...f.props.state,genome:'hg38',chrom:'chr2'},chromosomes:[{name:'chr2',size:1000}]});assert.equal(f.current.pins[0].available,false);assert.equal(f.current.pins[0].placement,manual);assert.equal(f.current.pins[0].assembly,'custom');assert.equal(f.current.pins[0].chrom,'local');}
 finally{await f.close();}
});

test('closing a selected card is not undone by subsequent LOD or layout changes',async()=>{
 const f=await fixture();try{await f.render({selectedFeature:feature});assert.equal(f.current.record,feature);await act(async()=>f.current.close());assert.equal(f.current.record,null);await f.render({sceneLevel:'genome',layout:'immersive'});assert.equal(f.current.record,null);await f.render({sceneLevel:'sequence'});assert.equal(f.current.record,null);}
 finally{await f.close();}
});

test('reverse-strand sequence pick retains its biological coordinate when view changes',async()=>{
 const f=await fixture();try{await f.render({sceneLevel:'sequence',strand:'-'});await act(async()=>f.current.selectFeature(feature,{world:[4,1,.4]}));await f.render({selectedFeature:feature});const coordinate=110-4*20/22;await f.render({view:{...f.props.view,center:120,span:40}});assert.equal(f.current.selectedPosition[0],-localXAtCoordinate(coordinate,f.props.view));await act(async()=>f.current.pinRecord(feature));assert.equal(f.current.pins[0].anchorCoordinate,coordinate);}
 finally{await f.close();}
});

test('legacy pins without display provenance reproject safely and same-object source extent changes invalidate old world points',async()=>{
 const f=await fixture();try{await f.render({sceneLevel:'genome',view:{...f.props.view,pinnedCards:[{key:'legacy',record:feature,position:[99,88,77],assembly:'custom',chrom:'local'}]}});assert.deepEqual(f.current.pins[0].location,broadSceneFeaturePosition(feature,f.props.state,[],'genome'));await act(async()=>f.current.selectFeature(feature,{world:[-9,2,.9]}));await f.render({selectedFeature:feature});assert.deepEqual(f.current.selectedPosition,[-9,2,.9]);await f.render({state:{...f.props.state,sequence:'A'.repeat(40),sequenceRevision:{id:'new-revision'}}});assert.deepEqual(f.current.selectedPosition,broadSceneFeaturePosition(feature,f.props.state,[],'genome'));assert.deepEqual(f.current.pins[0].location,broadSceneFeaturePosition(feature,f.props.state,[],'genome'));}
 finally{await f.close();}
});

test('pinned world provenance cannot revive after a geometry ABA roundtrip or a fresh scene mount',async()=>{
 const f=await fixture();let saved;
 try{await act(async()=>f.current.selectFeature(feature,{world:[-5,2,.9]}));await f.render({selectedFeature:feature});await act(async()=>f.current.pinRecord(feature));saved=f.current.pins.map(({location,available,placement,...item})=>item);await f.render({view:{...f.props.view,pinnedCards:saved}});assert.deepEqual(f.current.pins[0].location,[-5,2,.9]);await f.render({sceneLevel:'genome'});await f.render({sceneLevel:'chromosome'});assert.deepEqual(f.current.pins[0].location,broadSceneFeaturePosition(feature,f.props.state,[],'chromosome'));assert.notDeepEqual(f.current.pins[0].location,[-5,2,.9]);}
 finally{await f.close();}
 const reopened=await fixture();try{await reopened.render({view:{...reopened.props.view,pinnedCards:JSON.parse(JSON.stringify(saved))}});assert.deepEqual(reopened.current.pins[0].location,broadSceneFeaturePosition(feature,reopened.props.state,[],'chromosome'));assert.notDeepEqual(reopened.current.pins[0].location,[-5,2,.9]);}finally{await reopened.close();}
});
