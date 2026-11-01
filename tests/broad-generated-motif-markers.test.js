import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import * as THREE from 'three';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
import {createAutomaticPublisher} from '../shared/automatic-presentation.js';
import {createAutomaticProjectionReader} from '../shared/automatic-projection-reader.js';
const presentation=new URL('../src/ScenePresentationContext.jsx',import.meta.url).href;
const stub='data:text/javascript;base64,'+Buffer.from('export function Html(){return null}export function SceneViewInformation(){return null}').toString('base64');
const compile=actualJsxCompiler({aliases:new Map([[presentation,stub]])});
const {ChromosomeOverview}=await import(await compile(new URL('../src/SceneChromosomeRenderers.jsx',import.meta.url)));
extend(THREE);
function fixture(){
 const state={genome:'hg38',chrom:'chr11',start:100,end:112,sequence:'ACGTACGTACGT',reference:'ACGTACGTACGT',annotations:[],tracks:[],overlays:{},sequenceRevision:{id:'r'}};
 let context={owner:'w',genome:state.genome,chrom:state.chrom,start:100,sequence:state.sequence,revision:'r',domain:'project',historyIndex:null,draftPending:false};
 const source={...context};delete source.owner;delete source.historyIndex;delete source.draftPending;
 const result={owner:'w',source,motifs:{hits:[{id:'m',start:1,end:4,name:'Local prediction',strand:'+',score:2.75}]}};
 const publisher=createAutomaticPublisher({setPresentation(){},transition:fn=>fn(),readContext:()=>context});publisher.publish(result,'ready');
 const data=createAutomaticProjectionReader(publisher)({state,sourceData:state,workspaceId:'w',historyIndex:null,draftPending:false,analyses:[],hasEvidenceIntent:false,evidenceTracks:[]},result);
 return {state,publisher,data,result,retire(){context={...context,chrom:'chr2'};publisher.reconcileContext();}};
}
test('actual chromosome renderer exposes current source-gated local motif predictions at broad scale',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const f=fixture(),canvas={width:200,height:200},root=createRoot(canvas);let scene;
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:200,height:200,top:0,left:0},frameloop:'never',dpr:1,onCreated:value=>{scene=value.scene;}});
  await act(async()=>root.render(React.createElement(ChromosomeOverview,{state:f.state,view:{center:106},chromosomes:[{name:'chr11',size:1000000}],automaticTracks:f.data.tracks,workingGeneOverview:null,onHover(){},onSelect(){}})));
  const markers=[];scene.traverse(object=>{if(object.userData.diagnosticRole==='generated-motif-marker')markers.push(object);});
  assert.equal(markers.length,1,'eligible original Automatic prediction must not disappear in chromosome view');
  assert.equal(markers[0].material.color.getHexString(),'ffd166');
  assert.equal(markers[0].userData.start,101);assert.equal(markers[0].userData.end,104);
 }finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});
