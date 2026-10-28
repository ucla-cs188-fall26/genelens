import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot,extend,advance} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState,applyAction} from '../shared/model.js';
import {projectEvidenceData} from '../shared/automatic-presentation.js';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';

const require=createRequire(import.meta.url),THREE=require('three');extend(THREE);
let serial=0;
async function compile(source){return 'data:text/javascript;base64,'+Buffer.from((await transform(source,{loader:'jsx',format:'esm'})).code).toString('base64')+'#caption-'+(++serial);}
function imports(source,url,replace={}){
 return source.replace(/^import ([^\r\n]+?) from (['"])([^'"]+)\2;/gm,(original,binding,quote,name)=>{
  if(Object.hasOwn(replace,name))return replace[name];
  const target=name.startsWith('.')?new URL(name,url).href:pathToFileURL(require.resolve(name)).href;
  return `import ${binding} from ${JSON.stringify(target)};`;
 });
}
function text(node){if(node==null||typeof node==='boolean')return '';if(typeof node!=='object')return String(node);return [node.props?.children].flat(Infinity).map(text).join('');}

class NativeElement{
 constructor(tag){this.tagName=tag;this.style={};this.children=[];this.parentNode=null;this.className='';}
 appendChild(node){if(node.parentNode)node.parentNode.removeChild(node);this.children.push(node);node.parentNode=this;return node;}
 prepend(node){this.appendChild(node);this.children.unshift(this.children.pop());}
 removeChild(node){const index=this.children.indexOf(node);assert.ok(index>=0);this.children.splice(index,1);node.parentNode=null;return node;}
 getContext(){return {fillText(){}};}
}

async function fixture(run){
 const previous={document:globalThis.document,act:globalThis.IS_REACT_ACT_ENVIRONMENT,native:globalThis.__captionNative};let root;
 const roots=[];
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.document={createElement:tag=>new NativeElement(tag)};
  globalThis.__captionNative={domRoot:{createRoot(element){
   const native={element,tree:null,submissions:0,closed:false,render(tree){assert.equal(this.closed,false);this.tree=tree;this.submissions++;assert.ok(this.submissions<128);},unmount(){this.closed=true;}};
   roots.push(native);return native;
  }}};
  // Real installed Drei hooks, layout effect and useFrame. Only its native
  // ReactDOM root output is substituted, not Html or its camera/context logic.
  const dreiFile=require.resolve('@react-three/drei/web/Html.js'),dreiURL=pathToFileURL(dreiFile),dreiSource=await readFile(dreiFile,'utf8');
  assert.match(dreiSource,/ReactDOM\.createRoot\(el\)/);assert.match(dreiSource,/React\.useLayoutEffect\(\(\) => \{\s*isMeshSizeSet\.current = false;/);
  const compiledDrei=await compile(imports(dreiSource,dreiURL,{'react-dom/client':'const ReactDOM=globalThis.__captionNative.domRoot;'}));
  const contextURL=new URL('../src/ScenePresentationContext.jsx',import.meta.url),contextSource=await readFile(contextURL,'utf8');
  const compiledContext=await compile(imports(contextSource,contextURL,{'@react-three/drei':`import {Html as DreiHtml} from ${JSON.stringify(compiledDrei)};`}));
  const {HtmlPortalContext}=await import(compiledContext);
  const compiledTranscriptPresentation=await actualJsxCompiler({aliases:new Map([[contextURL.href,compiledContext]])})(new URL('../src/TranscriptContextPresentation.jsx',import.meta.url));
  const lineURL=new URL('../src/StableLine.jsx',import.meta.url),compiledLine=await compile(imports(await readFile(lineURL,'utf8'),lineURL));
  const molecularURL=new URL('../src/SceneMolecularRenderers.jsx',import.meta.url),molecularSource=await readFile(molecularURL,'utf8');
  const compiledNavigationBases=await actualJsxCompiler()(new URL('../src/NavigationBaseTiming.jsx',import.meta.url));
  const compiledNavigationLayers=await actualJsxCompiler()(new URL('../src/NavigationLayerTiming.jsx',import.meta.url));
  const compiledMolecule=await compile(imports(molecularSource,molecularURL,{
   './ScenePresentationContext.jsx':`import {Html,HtmlPortalContext,PresentationBudgetContext} from ${JSON.stringify(compiledContext)};`,
   './NavigationBaseTiming.jsx':`import NavigationBaseTiming from ${JSON.stringify(compiledNavigationBases)};`,
   './NavigationLayerTiming.jsx':`import NavigationLayerTiming from ${JSON.stringify(compiledNavigationLayers)};`,
   './StableLine.jsx':`import Line from ${JSON.stringify(compiledLine)};`,
   // No tracks, guides or transcript alternatives exist in this bounded fixture.
   // Their presentation siblings are outside the caption proof, not mocked
   // scientific results. Model/projection/geometry/Html code remains actual.
   './SceneTranscriptRenderers.jsx':'const TranscriptParts=()=>null,GeneSpanMarker=()=>null;',
   './SceneEvidenceRenderers.jsx':'const EvidenceLanes=()=>null;',
   './SceneOverflowChoice.jsx':'const OverflowChoice=()=>null;',
   './TranscriptContextPresentation.jsx':`import TranscriptContextPresentation from ${JSON.stringify(compiledTranscriptPresentation)};`,
  }));
  const {Molecule}=await import(compiledMolecule);
  const initial=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'caption-proof',start:0,sequence:'ACGT'.repeat(30),source:'SIMULATED',tracks:[]}});
  const containerA=new NativeElement('portal-a'),containerB=new NativeElement('portal-b');let portal={current:containerA},state=initial,draftPending=false;
  const context=()=>({sourceData:state,state,historyIndex:null,draftPending,workspaceId:'caption-work',analyses:state.analyses,evidenceTracks:[],hasEvidenceIntent:false});
  let props={state,view:{...state.view,span:36,center:18,rotation:0,reducedMotion:true},data:projectEvidenceData(context(),null),peers:[],onSelect(){},onHover(){},onRange(){},interactionMode:'inspect',selectedRange:{start:0,end:1},strand:'+',workspaceId:'caption-work'};
  const canvas={width:640,height:480,style:{},parentNode:containerA},gl={domElement:canvas,render(){},setSize(){},setPixelRatio(){}};let store;
  root=createRoot(canvas);await root.configure({gl,size:{width:640,height:480,top:0,left:0},camera:{position:[0,0,21],fov:36},frameloop:'never',dpr:1,onCreated:value=>{store=value;}});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(HtmlPortalContext.Provider,{value:portal},React.createElement(Molecule,props))));};
  const caption=()=>{const found=roots.filter(item=>!item.closed&&text(item.tree).includes(' bp window'));assert.equal(found.length,1);return found[0];};
  const frame=()=>advance(store.clock.elapsedTime+1,false,store.get());
  const close=async()=>{await act(async()=>root.unmount());root=null;};
  await render({});frame();
  await run({render,caption,roots,containerA,containerB,frame,close,get props(){return props;},get store(){return store;},
   async heldDraft(){draftPending=true;await render({data:projectEvidenceData(context(),null)});},
   async acknowledgedEdit(){state=applyAction(state,{id:'actual-edit-ack',type:'edit',payload:{start:0,end:1,sequence:'T',strand:'+'}});draftPending=false;await render({state,data:projectEvidenceData(context(),null),selectedRange:{start:1,end:1}});},
   async portal(value){portal=value;await render({});},
   async samePortalTarget(value){portal.current=value;await render({});},
   async remount(){await act(async()=>root.render(null));await render({});},
  });
 }finally{
  if(root)await act(async()=>root.unmount());
  if(previous.document===undefined)delete globalThis.document;else globalThis.document=previous.document;
  if(previous.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous.act;
  if(previous.native===undefined)delete globalThis.__captionNative;else globalThis.__captionNative=previous.native;
 }
}

test('actual Molecule held draft and model edit ACK preserve caption output without redundant native root submissions',async()=>{
 await fixture(async f=>{
  const native=f.caption(),submissions=native.submissions,tree=native.tree,originalSequence=f.props.state.sequence;
  assert.equal(text(tree),'36 bp window · Sequence layout · + strand · 5′ → 3′ · schematic');
  await f.heldDraft();assert.equal(f.props.state.sequence,originalSequence);assert.equal(f.caption(),native);assert.equal(native.submissions,submissions,'unchanged held-draft context must not resubmit caption');
  await f.acknowledgedEdit();assert.equal(f.props.state.sequence,'T'+originalSequence.slice(1));assert.equal(f.caption(),native);assert.equal(native.submissions,submissions,'actual model ACK/caret update must not resubmit unchanged caption');
  assert.equal(native.tree,tree);assert.equal(native.element.parentNode,f.containerA);
  await f.render({selectedRange:{start:2,end:3}});assert.equal(native.submissions,submissions);
 });
});

test('caption displayed inputs portal context and live camera frames retain exact behavior without remounting geometry',async()=>{
 await fixture(async f=>{
  const initial=f.caption(),sceneChildren=f.store.scene.children.slice(),bounds=initial.tree.props.style;
  assert.deepEqual(bounds,{position:'absolute',transform:'translate3d(-50%,-50%,0)',pointerEvents:'none',whiteSpace:'nowrap',fontSize:12,color:'#a5b6c3'});
  let before=initial.submissions;
  await f.render({strand:'-'});assert.match(text(f.caption().tree),/Sequence layout · - strand/);assert.ok(initial.submissions>before);before=initial.submissions;
  await f.render({view:{...f.props.view,theme:'light'}});assert.equal(f.caption().tree.props.style.color,'#435669');assert.ok(initial.submissions>before);
  await f.render({view:{...f.props.view,span:500}});assert.equal(text(f.caption().tree),'500 bp window · Exact sequence not loaded at every displayed coordinate; neutral scaffold');
  await f.render({view:{...f.props.view,span:4000}});assert.equal(text(f.caption().tree),'4,000 bp window · coarse coordinate backbone; individual turns not rendered');
  await f.render({view:{...f.props.view,span:36}});assert.match(text(f.caption().tree),/Sequence layout · - strand/);
  const native=f.caption(),calls=native.submissions;f.frame();const transform=native.element.style.transform;
  f.store.camera.position.x+=2;f.frame();assert.notEqual(native.element.style.transform,transform,'actual Drei useFrame continues camera positioning across memo bailout');assert.equal(native.submissions,calls);
  await f.samePortalTarget(f.containerB);const moved=f.caption();assert.notEqual(moved,native);assert.equal(native.closed,true);assert.equal(moved.element.parentNode,f.containerB);assert.match(text(moved.tree),/36 bp window/);
  await f.portal({current:f.containerA});const newContext=f.caption();assert.notEqual(newContext,moved);assert.equal(moved.closed,true);assert.equal(newContext.element.parentNode,f.containerA);
  assert.equal(f.store.scene.children[0],sceneChildren[0],'portal update does not remount molecule geometry');
  await f.remount();assert.equal(newContext.closed,true);assert.notEqual(f.caption(),newContext);assert.equal(f.caption().element.parentNode,f.containerA);
  await f.close();assert.ok(f.roots.every(item=>item.closed));assert.equal(f.containerA.children.length,0);assert.equal(f.containerB.children.length,0);
 });
});
