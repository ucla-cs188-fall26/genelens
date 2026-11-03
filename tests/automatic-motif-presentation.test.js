import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {createRequire} from 'node:module';
const THREE=createRequire(import.meta.url)('three');
import {projectAutomaticLayer} from '../shared/automatic-presentation.js';
import {AUTOMATIC_MOTIF_COLOR,isGeneratedAutomaticMotifTrack,automaticMotifPresentationColor} from '../shared/automatic-motif-presentation.js';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
const generated=()=>projectAutomaticLayer('motifs',{hits:[{id:'local-hit',name:'Local prediction',start:10,end:20,strand:'+',score:2.75,unknown:{kept:true}}]},{start:0});
test('gold belongs only to exact original generated motif identity and never changes evidence',()=>{
 const track=generated(),before=structuredClone(track);assert.equal(isGeneratedAutomaticMotifTrack(track),true);assert.equal(automaticMotifPresentationColor(track,'#b4bece'),AUTOMATIC_MOTIF_COLOR);assert.deepEqual(track,before);
 assert.equal(isGeneratedAutomaticMotifTrack({...track,label:track.label+' (loaded interval only)'}),true,'wide-view loaded-interval copy keeps motif identity');
 for(const change of [{id:'user-motifs'},{kind:'genes'},{source:'User import'},{label:'User predictions'}]){const other={...track,...change};assert.equal(isGeneratedAutomaticMotifTrack(other),false);assert.equal(automaticMotifPresentationColor(other,'#b4bece'),'#b4bece');}
 assert.equal(automaticMotifPresentationColor({id:'user',kind:'custom',label:track.label},'#b4bece'),'#b4bece');assert.equal(automaticMotifPresentationColor(undefined,'#fallback'),'#fallback');
});
const {TrackInstances}=await import(await actualJsxCompiler()(new URL('../src/SceneEvidenceRenderers.jsx',import.meta.url)));extend(THREE);
test('actual THREE material distinguishes generated motifs while user custom tracks retain original gray',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:200,height:200},root=createRoot(canvas);let scene;
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:200,height:200,top:0,left:0},frameloop:'never',dpr:1,onCreated:state=>{scene=state.scene;}});const generatedTrack={...generated(),visibleCount:1};
  const render=async track=>{await act(async()=>root.render(React.createElement(TrackInstances,{track,row:0,min:0,max:100,center:50,span:100,onSelect(){},onHover(){}})));return scene.children.flatMap(node=>{const meshes=[];node.traverse(child=>{if(child.isInstancedMesh)meshes.push(child);});return meshes;})[0];};
  let mesh=await render(generatedTrack);assert.ok(mesh);assert.equal(mesh.material.color.getHexString(),'ffd166');assert.equal(mesh.material.opacity,.88);assert.equal(mesh.userData.trackId,'automatic-motifs');assert.equal(mesh.count,1);assert.deepEqual(mesh.geometry.parameters,{width:1,height:.4,depth:.65,widthSegments:1,heightSegments:1,depthSegments:1});assert.equal(generatedTrack.features[0].score,2.75);
  mesh=await render({...generatedTrack,source:'User import'});assert.equal(mesh.material.color.getHexString(),'b4bece');
 }finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});
