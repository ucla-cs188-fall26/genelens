import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {createRequire} from 'node:module';
const THREE=createRequire(import.meta.url)('three');
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
import {createAutomaticPublisher} from '../shared/automatic-presentation.js';
import {createAutomaticProjectionReader} from '../shared/automatic-projection-reader.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
import {readFile} from 'node:fs/promises';
const presentation=new URL('../src/ScenePresentationContext.jsx',import.meta.url).href;
const stub='data:text/javascript;base64,'+Buffer.from('export function Html(){return null}export function SceneViewInformation(){return null}').toString('base64');
const compile=actualJsxCompiler({aliases:new Map([[presentation,stub]])});
const {ChromosomeOverview,Chromosomes}=await import(await compile(new URL('../src/SceneChromosomeRenderers.jsx',import.meta.url)));
const {default:BroadAutomaticMotifs}=await import(await compile(new URL('../src/BroadAutomaticMotifs.jsx',import.meta.url)));
extend(THREE);
function fixture({start=100,sequence='ACGTACGTACGT',hits=[{id:'m',start:1,end:4,name:'Local prediction',strand:'+',score:2.75}]}={}){
 const state={genome:'hg38',chrom:'chr11',start,end:start+sequence.length,sequence,reference:sequence,annotations:[],tracks:[],overlays:{},sequenceRevision:{id:'r'}};
 let context={owner:'w',genome:state.genome,chrom:state.chrom,start,sequence:state.sequence,revision:'r',domain:'project',historyIndex:null,draftPending:false};
 const source={...context};delete source.owner;delete source.historyIndex;delete source.draftPending;
 const result={owner:'w',source,motifs:{hits}};
 const publisher=createAutomaticPublisher({setPresentation(){},transition:fn=>fn(),readContext:()=>context});publisher.publish(result,'ready');
 const data=createAutomaticProjectionReader(publisher)({state,sourceData:state,workspaceId:'w',historyIndex:null,draftPending:false,analyses:[],hasEvidenceIntent:false,evidenceTracks:[]},result);
 return {state,publisher,data,result,retire(kind='chrom'){if(kind==='draft'){publisher.invalidateDraft({...context,sequence:context.sequence+'A',revision:'edited'});return;}context={...context,...(kind==='source'?{revision:'new-source'}:kind==='owner'?{owner:'other-workspace'}:{chrom:'chr2'})};publisher.reconcileContext();}};
}
test('actual chromosome renderer exposes current source-gated local motif predictions at broad scale',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const f=fixture(),canvas={width:200,height:200},root=createRoot(canvas);let scene;
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:200,height:200,top:0,left:0},frameloop:'never',dpr:1,onCreated:value=>{scene=value.scene;}});
  for(const Component of [ChromosomeOverview,Chromosomes]){
  await act(async()=>root.render(React.createElement(Component,{state:f.state,view:{center:106},chromosomes:[{name:'chr11',size:1000000}],automaticTracks:f.data.tracks,atlasGenePublication:{publicationScope:null},workingGeneOverview:null,onHover(){},onSelect(){}})));
  const markers=[];scene.traverse(object=>{if(object.userData.diagnosticRole==='generated-motif-marker')markers.push(object);});
  assert.equal(markers.length,1,'eligible original Automatic prediction must not disappear in chromosome view');
  assert.equal(markers[0].material.color.getHexString(),'ffd166');
  assert.equal(markers[0].userData.start,101);assert.equal(markers[0].userData.end,104);
  }
 }finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});

test('actual broad markers retain interval identity and synchronously deny retired source picks',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const f=fixture(),canvas={width:200,height:200},root=createRoot(canvas),selected=[];let scene;
 const props={automaticTracks:f.data.tracks,state:f.state,chromosomes:[{name:'chr11',size:1000000}],onSelect:(...args)=>selected.push(args),onHover(){}};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:200,height:200,top:0,left:0},frameloop:'never',dpr:1,onCreated:value=>{scene=value.scene;}});
  const draw=async(extra={})=>{await act(async()=>root.render(React.createElement(BroadAutomaticMotifs,{...props,...extra})));const found=[];scene.traverse(object=>{if(object.userData.diagnosticRole==='generated-motif-marker')found.push(object);});return found;};
  for(const level of ['genome','chromosome']){
   const [mesh]=await draw({level});assert.ok(mesh);assert.equal(mesh.count,1);assert.equal(mesh.material.color.getHexString(),'ffd166');
   assert.equal(mesh.geometry.type,'OctahedronGeometry');assert.equal(mesh.geometry.parameters.radius,.14);
  }
  const [mesh]=await draw({level:'genome'}),event={button:0,nativeEvent:{button:0},instanceId:0,point:new THREE.Vector3(1,2,3),stopPropagation(){}};
  mesh.__r3f.handlers.onClick(event);assert.equal(selected.length,1);
  const record=selected[0][0];assert.equal(record.id,'m');assert.equal(record.kind,'Motif prediction');assert.equal(record.track,'automatic-motifs');assert.equal(record.start,101);assert.equal(record.end,104);assert.equal(record.score,2.75);assert.equal(record[AUTOMATIC_PRESENTATION_GATE],f.data.tracks[0][AUTOMATIC_PRESENTATION_GATE]);assert.match(record.description,/loaded input only/);
  const before=JSON.stringify(f.result);f.retire();assert.equal(mesh.parent.visible,false,'original publisher notification immediately hides stale mounted geometry');
  mesh.__r3f.handlers.onClick(event);assert.equal(selected.length,1);const hits=[];assert.doesNotThrow(()=>mesh.raycast({},hits));assert.deepEqual(hits,[]);assert.equal(JSON.stringify(f.result),before);
 }finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});

test('imported lookalikes, unknown gates, wrong identities and out-of-bounds records do not gain broad generated markers',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const f=fixture(),canvas={width:20,height:20},root=createRoot(canvas);let scene;
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1,onCreated:value=>{scene=value.scene;}});
  const original=f.data.tracks[0];
  for(const track of [{...original,[AUTOMATIC_PRESENTATION_GATE]:undefined},{...original,source:'User import'},{...original,id:'imported-motifs'},{...original,features:[{start:10,end:1000001}]}]){
   await act(async()=>root.render(React.createElement(BroadAutomaticMotifs,{automaticTracks:[track],state:f.state,chromosomes:[{name:'chr11',size:1000000}],level:'chromosome'})));
   let count=0;scene.traverse(object=>{if(object.userData.diagnosticRole==='generated-motif-marker')count++;});assert.equal(count,0);
  }
  const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');assert.match(app,/automaticTracks=\{automaticData\.tracks\}/,'original source-gated projection bypasses overview label decoration without adopting a DTO');
 }finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});

test('original source, workspace and draft retirement synchronously hide mounted broad markers',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:20,height:20},root=createRoot(canvas);let scene;
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1,onCreated:value=>{scene=value.scene;}});
 for(const kind of ['source','owner','draft']){const f=fixture();await act(async()=>root.render(React.createElement(BroadAutomaticMotifs,{automaticTracks:f.data.tracks,state:f.state,chromosomes:[{name:'chr11',size:1000000}],level:'genome'})));let mesh;scene.traverse(object=>{if(object.userData.diagnosticRole==='generated-motif-marker')mesh=object;});assert.ok(mesh);assert.equal(mesh.visible,true);f.retire(kind);assert.equal(mesh.parent.visible,false,kind);const hits=[];mesh.raycast({},hits);assert.deepEqual(hits,[]);}
 }finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});

test('late chromosome metadata binds the actual recreated marker to original source retirement',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const f=fixture(),canvas={width:20,height:20},root=createRoot(canvas);let scene;
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1,onCreated:value=>{scene=value.scene;}});
 const draw=chromosomes=>act(async()=>root.render(React.createElement(BroadAutomaticMotifs,{automaticTracks:f.data.tracks,state:f.state,chromosomes,level:'chromosome'})));await draw([]);await draw([{name:'chr11',size:1000000}]);let mesh;scene.traverse(object=>{if(object.userData.diagnosticRole==='generated-motif-marker')mesh=object;});assert.ok(mesh);f.retire();let visible=true;for(let object=mesh;object;object=object.parent)visible&&=object.visible;assert.equal(visible,false,'late-created marker must remain under original synchronous gate');
 }finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});

test('reference genome predictions occupy their actual distinct positions along the chromosome rod',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const f=fixture({start:0,sequence:'A'.repeat(1000),hits:[{id:'near-start',start:90,end:110},{id:'near-end',start:890,end:910}]}),canvas={width:20,height:20},root=createRoot(canvas);let scene;
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1,onCreated:value=>{scene=value.scene;}});
 await act(async()=>root.render(React.createElement(BroadAutomaticMotifs,{automaticTracks:f.data.tracks,state:f.state,chromosomes:[{name:'chr2',size:2000},{name:'chr11',size:1000}],level:'genome'})));let mesh;scene.traverse(object=>{if(object.userData.diagnosticRole==='generated-motif-marker')mesh=object;});assert.ok(mesh);assert.equal(mesh.count,2);
 const positions=[0,1].map(index=>{const matrix=new THREE.Matrix4();mesh.getMatrixAt(index,matrix);return new THREE.Vector3().setFromMatrixPosition(matrix);});
 assert.ok(positions[0].y>1,'near-start prediction belongs near top of chr11 rod, not its center');assert.ok(positions[1].y<.5,'near-end prediction belongs near bottom of chr11 rod');assert.ok(positions.every(p=>p.y>=0&&p.y<=1.5),'both lie within actual half-height chromosome rod');assert.ok(positions[0].distanceTo(positions[1])>1);assert.equal(positions[0].x,positions[1].x);
 f.retire();assert.equal(mesh.parent.visible,false);
 }finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});
