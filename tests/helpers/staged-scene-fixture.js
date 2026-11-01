import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {actualJsxCompiler} from './actual-jsx-module.js';
import {initialState,applyAction} from '../../shared/model.js';
const require=createRequire(import.meta.url),THREE=require('three');extend(THREE);let serial=0;
export function sceneScheduler(){let serial=0;const tasks=new Map();return {schedule:fn=>{tasks.set(++serial,fn);return serial;},cancel:id=>tasks.delete(id),get size(){return tasks.size;},step(){const entry=tasks.entries().next().value;if(entry){tasks.delete(entry[0]);entry[1]();}},async drain(){let count=0;while(tasks.size){assert.ok(++count<100000,'Fixture projection must settle');await act(async()=>this.step());}}};}
class NativeElement{
 constructor(tag){this.tagName=tag;this.style={};this.children=[];this.parentNode=null;this.className='';}
 appendChild(node){if(node.parentNode)node.parentNode.removeChild(node);this.children.push(node);node.parentNode=this;return node;}
 prepend(node){this.appendChild(node);this.children.unshift(this.children.pop());}
 removeChild(node){const index=this.children.indexOf(node);assert.ok(index>=0);this.children.splice(index,1);node.parentNode=null;return node;}
 getContext(){return {fillText(){}};}
}
const text=node=>node==null||typeof node==='boolean'?'':typeof node!=='object'?String(node):[node.props?.children].flat(Infinity).map(text).join('');
export async function mountedSceneEvidence(run,{renderer='Molecule'}={}){
 if(!['Molecule','GeneStructure','SequenceEvidenceLayer'].includes(renderer))throw Error('Explicit actual scene renderer required');
 const saved={document:globalThis.document,act:globalThis.IS_REACT_ACT_ENVIRONMENT},key='__sceneNative'+(++serial),roots=[],scheduler=sceneScheduler();let root;
 try{
  globalThis.document={createElement:tag=>new NativeElement(tag)};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  globalThis[key]={createRoot(element){const native={element,tree:null,closed:false,render(tree){assert.equal(this.closed,false);this.tree=tree;},unmount(){this.closed=true;}};roots.push(native);return native;}};
  globalThis[key].createElement=tag=>new NativeElement(tag);globalThis[key].informationContainer=new NativeElement('viewport-information');
  const compile=async(source,options={})=>'data:text/javascript;base64,'+Buffer.from((await transform(source,{loader:'jsx',format:'esm',...options})).code).toString('base64')+'#scene-evidence-'+(++serial);
  const imports=(source,url)=>source.replace(/^import ([^\r\n]+?) from (['"])([^'"]+)\2;/gm,(_,binding,quote,path)=>'import '+binding+' from '+JSON.stringify(path.startsWith('data:')?path:path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)+';');
  // Actual installed Drei Html hooks; only its native ReactDOM output is adapted.
  const htmlURL=pathToFileURL(require.resolve('@react-three/drei/web/Html.js')),html=await readFile(htmlURL,'utf8');assert.match(html,/ReactDOM\.createRoot\(el\)/);
  const nativeHtml=await compile(imports(html.replace("import * as ReactDOM from 'react-dom/client';",`const ReactDOM=globalThis[${JSON.stringify(key)}];`),htmlURL));
  const contextURL=new URL('../../src/ScenePresentationContext.jsx',import.meta.url),context=await readFile(contextURL,'utf8');
  // Execute the actual registry/provider/effects. Capture only native DOM,
  // beside real geometry rather than projecting information through Html.
  const informationDOM=`
function captureInformation(type,props,...children){return React.createElement(typeof type==='string'?InformationDOM:type,typeof type==='string'?{...props,tag:type}:props,...children);}
function InformationDOM({tag,...props}){
 const owner=globalThis[${JSON.stringify(key)}],ref=React.useRef(null);
 if(!ref.current){ref.current=owner.createRoot(owner.createElement(tag));ref.current.information=true;}
 const native=ref.current;native.render({type:tag,props});
 React.useLayoutEffect(()=>{owner.informationContainer.appendChild(native.element);return()=>{native.unmount();owner.informationContainer.removeChild(native.element);};},[]);
 return null;
}`;
  const canonicalContext=await compile(imports(context.replace("import {Html as DreiHtml} from '@react-three/drei';",`import {Html as DreiHtml} from ${JSON.stringify(nativeHtml)};`),contextURL)+informationDOM,{jsxFactory:'captureInformation'});
  const {HtmlPortalContext,SceneViewInformationProvider,PresentationBudgetContext}=await import(canonicalContext),compiler=actualJsxCompiler({aliases:new Map([[contextURL.href,canonicalContext]])});
  const {Molecule,GeneStructure}=await import(await compiler(new URL('../../src/SceneMolecularRenderers.jsx',import.meta.url))),Renderer=renderer==='GeneStructure'?GeneStructure:Molecule;
  const SharedLayer=renderer==='SequenceEvidenceLayer'?(await import(await compiler(new URL('../../src/SequenceEvidenceLayer.jsx',import.meta.url)))).default:null,SceneRenderer=SharedLayer?props=>React.createElement(SharedLayer,{...props},({evidence,guides})=>React.createElement(Molecule,{...props,stagedEvidence:evidence,guideComplexes:guides})):Renderer;
  const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'construct',sequence:'ACGT'.repeat(30),source:'SIMULATED',tracks:[]}}),a={id:'A',kind:'custom',label:'Source A',features:[{id:'a',name:'Original A',start:5,end:10}]},selected=[];
  const container=new NativeElement('portal'),portal={current:container},canvas={width:640,height:480,style:{},parentNode:container,getBoundingClientRect:()=>({left:0,top:0,width:640,height:480}),closest:()=>null};let store;
  let props={state,data:{...state,tracks:[a]},view:{...state.view,center:18,span:36,reducedMotion:true},workspaceId:'workspace',userId:'A',strand:'+',peers:[],onSelect:(...args)=>selected.push(args),onHover(){},onRange(){},projectionScheduler:scheduler};
  root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},camera:{position:[0,0,21],fov:36},size:{width:640,height:480,top:0,left:0},frameloop:'never',dpr:1,onCreated:value=>{store=value;}});
  let sectionElement=null,overflowElement=null,sectionTree=null,overflowTree=null;
  function CaptureSection(){sectionTree=sectionElement.type(sectionElement.props);return null;}
  function CaptureOverflow(){overflowTree=overflowElement.type(overflowElement.props);return null;}
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(SceneViewInformationProvider,null,React.createElement(HtmlPortalContext.Provider,{value:portal},props.testPresentationBudget?React.createElement(PresentationBudgetContext.Provider,{value:props.testPresentationBudget},React.createElement(SceneRenderer,props)):React.createElement(SceneRenderer,props),sectionElement&&React.createElement(CaptureSection),overflowElement&&React.createElement(CaptureOverflow)))));};
  const meshes=()=>{const result=[];store.scene.traverse(node=>{if(node.isInstancedMesh&&node.userData.genomicTarget==='evidence'&&node.userData.trackId)result.push(node);});return result;};
  const transcriptMeshes=()=>{const result=[];store.scene.traverse(node=>{if(node.isInstancedMesh&&node.userData.genomicTarget==='evidence'&&!node.userData.trackId)result.push(node);});return result;};
  const rayFor=mesh=>{store.scene.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(mesh),center=bounds.getCenter(new THREE.Vector3());return new THREE.Raycaster(center.clone().add(new THREE.Vector3(0,0,10)),new THREE.Vector3(0,0,-1));};
  const instanceRayFor=(mesh,index=0)=>{store.scene.updateMatrixWorld(true);const matrix=new THREE.Matrix4();mesh.getMatrixAt(index,matrix);const center=new THREE.Vector3().setFromMatrixPosition(matrix).applyMatrix4(mesh.matrixWorld);return new THREE.Raycaster(center.clone().add(new THREE.Vector3(0,0,10)),new THREE.Vector3(0,0,-1));};
  const transcriptSpace=async()=>{store.camera.position.z=60;store.camera.updateMatrixWorld(true);store.camera.updateProjectionMatrix();await act(async()=>root.configure({size:{width:1440,height:1000,top:0,left:0},frameloop:'never'}));};
  const close=async()=>{await act(async()=>root.unmount());root=null;};
  const remount=async()=>{await act(async()=>root.render(null));await render({});};
  const openSection=async element=>{sectionElement=element;await render({});return sectionTree;},openOverflow=async element=>{overflowElement=element;await render({});return overflowTree;};
  const renderedText=()=>{for(const native of roots.filter(row=>!row.closed)){if(native.information){assert.equal(native.tree.type,'details');assert.equal(native.tree.props.className,'scene-view-information');assert.equal(native.tree.props.style,undefined);}else assert.doesNotMatch(text(native.tree),/Gene annotation: (?:pending|failed)|Reference gene annotations \u00b7 boxes|Preparing viewport evidence:/,'status prose must use stable information, not world Html');}return roots.filter(row=>!row.closed).map(row=>text(row.tree)).join('\n');};
  await render({});await run({render,scheduler,meshes,transcriptMeshes,openSection,openOverflow,selected,a,state,rayFor,instanceRayFor,transcriptSpace,roots,close,remount,text:renderedText,get props(){return props;}});
 }finally{if(root)await act(async()=>root.unmount());delete globalThis[key];if(saved.document===undefined)delete globalThis.document;else globalThis.document=saved.document;if(saved.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=saved.act;}
}
