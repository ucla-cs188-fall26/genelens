import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url),THREE=require('three');extend(THREE);
async function production(name){let source=await readFile(new URL(`../src/${name}.jsx`,import.meta.url),'utf8');source=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`).replace("import * as THREE from 'three';",`import THREE from ${JSON.stringify(pathToFileURL(require.resolve('three')).href)};`).replace("import {Html} from './ScenePresentationContext.jsx';",'const Html="test-html";').replace("import Line from './StableLine.jsx';",'const Line="test-line";').replace("import OverflowChoice from './SceneOverflowChoice.jsx';",'const OverflowChoice="test-overflow";').replace(/from '(\.\.?\/[^']+)'/g,(_,path)=>`from ${JSON.stringify(new URL('../src/'+path,import.meta.url).href)}`);const {code}=await transform(source,{loader:'jsx',format:'esm'});return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));}
const transcript=await production('SceneTranscriptRenderers'),Overflow=(await production('SceneOverflowChoice')).default;
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
async function fixture(){const canvas={width:100,height:100},root=createRoot(canvas);let scene;await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:100,height:100,top:0,left:0},frameloop:'never',dpr:1,onCreated:s=>{scene=s.scene;}});return {get scene(){return scene;},render:async(Component,props)=>act(async()=>root.render(React.createElement(Component,props))),close:async()=>act(async()=>root.unmount())};}
function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}

test('production transcript instances preserve clipped matrices, appearance and exact record callbacks',async()=>{
 const f=await fixture(),calls=[],parts=[{id:'left',start:-10,end:25},{id:'right',start:75,end:120}],props={parts,min:0,max:100,center:50,span:100,color:'#123456',appearance:'coding',onSelect:(...args)=>calls.push(args),onHover:part=>calls.push(part)};
 try{await f.render(transcript.TranscriptInstances,props);let mesh;f.scene.traverse(node=>{if(node.isInstancedMesh)mesh=node;});assert.equal(mesh.count,2);assert.equal(mesh.userData.genomicTarget,'evidence');const matrix=new THREE.Matrix4(),position=new THREE.Vector3(),rotation=new THREE.Quaternion(),scale=new THREE.Vector3();mesh.getMatrixAt(0,matrix);matrix.decompose(position,rotation,scale);assert.equal(position.x,-8.25);assert.equal(scale.x,5.5);assert.ok(Math.abs(scale.y-.48)<1e-6);
 const event={instanceId:1,point:new THREE.Vector3(1,2,3),stopPropagation(){}};mesh.__r3f.handlers.onClick(event);assert.deepEqual(calls.pop(),[parts[1],{world:[1,2,3],zoom:false}]);mesh.__r3f.handlers.onPointerOver(event);assert.equal(calls.pop(),parts[1]);mesh.__r3f.handlers.onPointerOut();assert.equal(calls.pop(),null);
 await f.render(transcript.TranscriptInstances,{...props,appearance:'utr'});assert.equal(mesh.material.color.getHexString(),'bdddd4');assert.equal(mesh.material.wireframe,false);await f.render(transcript.TranscriptInstances,{...props,appearance:'unknown'});assert.equal(mesh.material.wireframe,true);assert.equal(mesh.material.color.getHexString(),'123456');
 }finally{await f.close();}
});

test('production overflow keeps absolute paged indices, source coordinates and ctrl-only navigation',async()=>{
 const f=await fixture(),records=Array.from({length:205},(_,id)=>({id,name:'R'+id,start:id,end:id+1,...(id===100?{recordStart:500,recordEnd:600}:{})})),selected=[],navigated=[];let tree;function Capture(props){tree=Overflow(props);return null;}const props={records,label:'Records',onSelect:(record,options)=>selected.push({record,options}),onNavigate:(...args)=>navigated.push(args)};
 try{await f.render(Capture,props);let all=nodes(tree);await act(async()=>{all.find(n=>n.props?.['aria-label']==='Next overflow records').props.onClick();});await f.render(Capture,props);all=nodes(tree);const options=all.filter(n=>n.type==='option'&&n.props.value!=='');assert.equal(options.length,100);assert.equal(options[0].key,'100');assert.equal(options[0].props.value,100);const select=all.find(n=>n.type==='select');select.props.onPointerDown({ctrlKey:false});select.props.onChange({target:{value:'100'}});assert.equal(selected[0].record.start,500);assert.equal(selected[0].record.end,600);assert.deepEqual(selected[0].options,{zoom:false});assert.deepEqual(navigated,[]);select.props.onPointerDown({ctrlKey:true});select.props.onChange({target:{value:'100'}});assert.equal(selected.length,2);assert.deepEqual(selected[1],{record:selected[0].record,options:{zoom:true}});assert.deepEqual(navigated,[]);assert.equal(records[100].start,100);
 }finally{await f.close();}
});

test('renderer family uses canonical context and scene keeps one assembly ownership boundary',async()=>{
 const scene=(await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8'))+(await readFile(new URL('../src/SceneMolecularRenderers.jsx',import.meta.url),'utf8')),family=await readFile(new URL('../src/SceneTranscriptRenderers.jsx',import.meta.url),'utf8');assert.match(scene,/import \{TranscriptParts,GeneSpanMarker\} from '\.\/SceneTranscriptRenderers.jsx'/);assert.doesNotMatch(scene,/function (TranscriptInstances|TranscriptParts|GeneSpanMarker|OverflowChoice)\(/);assert.match(family,/import \{Html\} from '\.\/ScenePresentationContext.jsx'/);assert.doesNotMatch(family,/createContext|<Canvas|dispose=|new THREE\.(BoxGeometry|MeshStandardMaterial)/);assert.match(family,/parts\.slice\(0,128\)/);assert.match(family,/<OverflowChoice records=\{parts\}/);assert.match(family,/const MemoGeneSpanMarker=React\.memo\(GeneSpanMarkerContent\)/);
});

test('production transcript parts retain all overflow records while limiting geometry to 128 canonical segments',async()=>{
 const f=await fixture(),gene={id:'g',name:'G',start:0,end:2600,strand:'+',details:{transcriptModel:{id:'tx',status:'noncoding',strand:'+',exons:Array.from({length:130},(_,i)=>({start:i*20,end:i*20+10}))}}},before=JSON.stringify(gene);let tree;const onSelect=()=>{},onHover=()=>{};function Capture(props){tree=transcript.TranscriptParts(props);return null;}
 try{await f.render(Capture,{gene,min:0,max:2600,center:1300,span:2600,onSelect,onHover});const all=nodes(tree),batches=all.filter(n=>n.type===transcript.TranscriptInstances),overflow=all.find(n=>n.type==='test-overflow');assert.equal(batches.reduce((n,b)=>n+b.props.parts.length,0),128);assert.deepEqual(batches.map(b=>b.key),['unknown']);assert.equal(batches[0].props.onSelect,onSelect);assert.equal(batches[0].props.onHover,onHover);assert.equal(overflow.props.records.length,130);assert.equal(overflow.props.onSelect,onSelect);assert.equal(overflow.props.label,'130 transcript parts · 128 displayed');assert.equal(JSON.stringify(gene),before);
 }finally{await f.close();}
});

// Ordinary production consumers intentionally suppress overflow controls.
test('ordinary transcript parts still expose exactly one name label with controls suppressed',async()=>{
 const f=await fixture(),gene={id:'g',name:'HBB',start:0,end:100},parts=[{start:0,end:20,segmentType:'CDS'},{start:60,end:100,segmentType:'CDS'}];let tree;
 function Capture(props){tree=transcript.TranscriptParts(props);return null;}
 try{await f.render(Capture,{gene,preparedParts:parts,min:0,max:100,center:50,span:100,showControls:false,onSelect(){},onHover(){}});
 const all=nodes(tree),labels=all.filter(node=>node.props?.label?.kind==='Transcript');
 assert.equal(labels.length,1);assert.equal(labels[0].props.label.text,'HBB');
 assert.equal(all.filter(node=>node.type===transcript.TranscriptInstances).reduce((n,node)=>n+node.props.parts.length,0),2);
 assert.equal(all.filter(node=>node.type==='test-overflow').length,0);
 }finally{await f.close();}
});

test('source-owned structural visuals reproject while pending actions stay denied and source retirement hides them',async()=>{
 const f=await fixture(),calls=[],listeners=new Set();let current=true;
 const visualGate={isCurrent:()=>current,subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}},projectionGate={isCurrent:()=>false,subscribe:()=>()=>{}};
 const gene={id:'g',name:'HBB',start:0,end:100},structuralParts=[{start:0,end:20,segmentType:'CDS'},{start:60,end:100,segmentType:'CDS'}];
 const props={gene,structuralParts,visualGate,projectionGate,preparedParts:null,min:0,max:100,center:50,span:100,showControls:true,onSelect:()=>calls.push('select'),onHover:()=>calls.push('hover')};
 try{await f.render(transcript.TranscriptParts,props);let mesh;f.scene.traverse(node=>{if(node.isInstancedMesh)mesh=node;});assert.equal(mesh.visible,true);assert.equal(mesh.count,2);
 mesh.__r3f.handlers.onClick({instanceId:0,point:new THREE.Vector3(),stopPropagation(){}});mesh.__r3f.handlers.onPointerOver({instanceId:0,stopPropagation(){}});assert.deepEqual(calls,[]);
 await f.render(transcript.TranscriptParts,{...props,min:10,max:90,center:50,span:80});const matrix=new THREE.Matrix4();mesh.getMatrixAt(0,matrix);assert.ok(Math.abs(matrix.elements[12]-(-9.625))<1e-6);
 await act(async()=>{current=false;for(const notify of listeners)notify();});assert.equal(mesh.visible,false);assert.deepEqual(calls,[]);
 }finally{await f.close();}
});

test('name label inspection keeps exact admitted model identity and denies retired action gate',async()=>{
 const f=await fixture(),gene={id:'g',name:'HBB',start:0,end:100},calls=[];let tree,labelTree,current=true;
 const projectionGate={isCurrent:()=>current,subscribe:()=>()=>{}};
 function PartsCapture(){tree=transcript.TranscriptParts({gene,preparedParts:[],min:0,max:100,center:50,span:100,showControls:false,projectionGate,onSelect:(...args)=>calls.push(args),onHover(){}});return null;}
 try{await f.render(PartsCapture,{});const label=nodes(tree).find(node=>node.props?.label?.kind==='Transcript');
 function LabelCapture(){const outer=label.type(label.props),child=nodes(outer).find(node=>typeof node.type==='function'&&node.props?.gene===gene);labelTree=child.type(child.props);return null;}
 await f.render(LabelCapture,{});const button=nodes(labelTree).find(node=>node.type==='button');
 button.props.onClick({stopPropagation(){}});assert.equal(calls.length,1);assert.equal(calls[0][0],gene);assert.deepEqual(calls[0][1],{zoom:false});
 current=false;button.props.onClick({stopPropagation(){}});assert.equal(calls.length,1);
 }finally{await f.close();}
});
