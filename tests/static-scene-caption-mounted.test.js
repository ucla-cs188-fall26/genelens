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
async function compile(source,options={}){return 'data:text/javascript;base64,'+Buffer.from((await transform(source,{loader:'jsx',format:'esm',...options})).code).toString('base64')+'#caption-'+(++serial);}
function imports(source,url,replace={}){
 return source.replace(/^import ([^\r\n]+?) from (['"])([^'"]+)\2;/gm,(original,binding,quote,name)=>{
  if(Object.hasOwn(replace,name))return replace[name];
  const target=name.startsWith('.')?new URL(name,url).href:pathToFileURL(require.resolve(name)).href;
  return `import ${binding} from ${JSON.stringify(target)};`;
 });
}
function text(node){if(node==null||typeof node==='boolean')return '';if(typeof node!=='object')return String(node);return [node.props?.children].flat(Infinity).map(text).join('');}
function nodes(node){return !node||typeof node!=='object'?[]:[node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
function captionText(tree){const section=nodes(tree).find(node=>node.props?.tag==='section'&&text(node).startsWith('Sequence representation'));return text(section?.props.children[1]);}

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
  globalThis.__captionNative={information:[],registrations:0,removals:0,statusContainer:new NativeElement('viewport-information'),createElement:tag=>new NativeElement(tag),domRoot:{createRoot(element){
   const native={element,tree:null,submissions:0,closed:false,render(tree){assert.equal(this.closed,false);this.tree=tree;this.submissions++;assert.ok(this.submissions<128);},unmount(){this.closed=true;}};
   roots.push(native);return native;
  }}};
  // Real installed Drei hooks, layout effect and useFrame. Only its native
  // ReactDOM root output is substituted, not Html or its camera/context logic.
  const dreiFile=require.resolve('@react-three/drei/web/Html.js'),dreiURL=pathToFileURL(dreiFile),dreiSource=await readFile(dreiFile,'utf8');
  assert.match(dreiSource,/ReactDOM\.createRoot\(el\)/);assert.match(dreiSource,/React\.useLayoutEffect\(\(\) => \{\s*isMeshSizeSet\.current = false;/);
  const compiledDrei=await compile(imports(dreiSource,dreiURL,{'react-dom/client':'const ReactDOM=globalThis.__captionNative.domRoot;'}));
  const contextURL=new URL('../src/ScenePresentationContext.jsx',import.meta.url),contextSource=await readFile(contextURL,'utf8');
  assert.match(contextSource,/set\(id,entry\)\{entries\.set/);assert.match(contextSource,/remove\(id\)\{if\(entries\.delete/);
  // Execute the ACTUAL provider, registry, subscription and registration
  // cleanup. Only DOM output is captured beside the real R3F geometry.
  const instrumented=contextSource.replace('set(id,entry){','set(id,entry){globalThis.__captionNative.registrations++;').replace('remove(id){','remove(id){globalThis.__captionNative.removals++;');
  const nativeInformation=`
function captureInformation(type,props,...children){return React.createElement(typeof type==='string'?InformationDOM:type,typeof type==='string'?{...props,tag:type}:props,...children);}
function InformationDOM({tag,...props}){
 const owner=globalThis.__captionNative,ref=React.useRef(null);
 if(!ref.current)ref.current={element:owner.createElement(tag),tree:null,submissions:0,closed:false};
 const entry=ref.current;entry.tree={type:tag,props};entry.submissions++;
 React.useLayoutEffect(()=>{owner.information.push(entry);owner.statusContainer.appendChild(entry.element);return()=>{entry.closed=true;owner.statusContainer.removeChild(entry.element);};},[]);
 return null;
}`;
  const compiledContext=await compile(imports(instrumented,contextURL,{'@react-three/drei':`import {Html as DreiHtml} from ${JSON.stringify(compiledDrei)};`})+nativeInformation,{jsxFactory:'captureInformation'});
  const {HtmlPortalContext,SceneViewInformationProvider}=await import(compiledContext);
  const compiledTranscriptPresentation=await actualJsxCompiler({aliases:new Map([[contextURL.href,compiledContext]])})(new URL('../src/TranscriptContextPresentation.jsx',import.meta.url));
  const lineURL=new URL('../src/StableLine.jsx',import.meta.url),compiledLine=await compile(imports(await readFile(lineURL,'utf8'),lineURL));
  const molecularURL=new URL('../src/SceneMolecularRenderers.jsx',import.meta.url),molecularSource=await readFile(molecularURL,'utf8');
  const compiledNavigationBases=await actualJsxCompiler()(new URL('../src/NavigationBaseTiming.jsx',import.meta.url));
  const compiledNavigationLayers=await actualJsxCompiler()(new URL('../src/NavigationLayerTiming.jsx',import.meta.url));
  const compiledMolecule=await compile(imports(molecularSource,molecularURL,{
   './ScenePresentationContext.jsx':`import {Html,HtmlPortalContext,PresentationBudgetContext,SceneViewInformation} from ${JSON.stringify(compiledContext)};`,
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
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(SceneViewInformationProvider,null,React.createElement(HtmlPortalContext.Provider,{value:portal},React.createElement(Molecule,props)))));};
  const caption=()=>{const found=globalThis.__captionNative.information.filter(item=>!item.closed&&captionText(item.tree).includes(' bp window'));assert.equal(found.length,1);assert.equal(roots.some(item=>!item.closed&&text(item.tree).includes(' bp window')),false,'caption prose must not use world Html');return found[0];};
  const frame=()=>advance(store.clock.elapsedTime+1,false,store.get());
  const close=async()=>{await act(async()=>root.unmount());root=null;};
  await render({});frame();
  await run({render,caption,captionText:()=>captionText(caption().tree),roots,containerA,containerB,frame,close,get registrations(){return globalThis.__captionNative.registrations;},get information(){return globalThis.__captionNative.information;},get statusContainer(){return globalThis.__captionNative.statusContainer;},get props(){return props;},get store(){return store;},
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

test('actual Molecule held draft and model edit ACK preserve exact stable caption without redundant registry publication',async()=>{
 await fixture(async f=>{
  const native=f.caption(),registrations=f.registrations,originalSequence=f.props.state.sequence;
  assert.equal(f.captionText(),'36 bp window · Sequence layout · + strand · 5′ → 3′ · schematic');
  await f.heldDraft();assert.equal(f.props.state.sequence,originalSequence);assert.equal(f.caption(),native);assert.equal(f.registrations,registrations,'unchanged held draft must not republish caption');
  await f.acknowledgedEdit();assert.equal(f.props.state.sequence,'T'+originalSequence.slice(1));assert.equal(f.caption(),native);assert.equal(f.registrations,registrations,'model ACK/caret update must not republish unchanged caption');
  assert.equal(native.element.parentNode,f.statusContainer);assert.equal(native.tree.type,'details');assert.equal(native.tree.props.className,'scene-view-information');
  await f.render({selectedRange:{start:2,end:3}});assert.equal(f.registrations,registrations);
 });
});

test('stable caption retains exact displayed inputs across live camera/portal changes without remounting geometry',async()=>{
 await fixture(async f=>{
  const initial=f.caption(),sceneChildren=f.store.scene.children.slice();assert.equal(initial.tree.props.style,undefined);assert.deepEqual(initial.element.style,{});
  let before=f.registrations;
  await f.render({strand:'-'});assert.match(f.captionText(),/Sequence layout · - strand/);assert.ok(f.registrations>before);
  await f.render({view:{...f.props.view,theme:'light'}});assert.equal(f.caption().tree.props.style,undefined,'theme follows viewport chrome, not world positioning styles');
  await f.render({view:{...f.props.view,span:500}});assert.equal(f.captionText(),'500 bp window · Exact sequence not loaded at every displayed coordinate; neutral scaffold');
  await f.render({view:{...f.props.view,span:4000}});assert.equal(f.captionText(),'4,000 bp window · coarse coordinate backbone; individual turns not rendered');
  await f.render({view:{...f.props.view,span:36}});assert.match(f.captionText(),/Sequence layout · - strand/);
  const native=f.caption(),registrations=f.registrations;f.frame();const transform=native.element.style.transform;
  f.store.camera.position.x+=2;f.frame();assert.equal(native.element.style.transform,transform,'camera movement cannot move viewport information');assert.equal(f.registrations,registrations);
  await f.samePortalTarget(f.containerB);assert.equal(f.caption(),native);assert.equal(native.closed,false);assert.equal(native.element.parentNode,f.statusContainer);assert.match(f.captionText(),/36 bp window/);
  await f.portal({current:f.containerA});const newContext=f.caption();assert.equal(newContext,native);assert.equal(newContext.element.parentNode,f.statusContainer);
  assert.equal(f.store.scene.children[0],sceneChildren[0],'portal update does not remount molecule geometry');
  await f.remount();assert.equal(newContext.closed,true);assert.notEqual(f.caption(),newContext);assert.equal(f.caption().element.parentNode,f.statusContainer);
  await f.close();assert.ok(f.roots.every(item=>item.closed));assert.ok(f.information.every(item=>item.closed));assert.equal(f.statusContainer.children.length,0);assert.equal(f.containerA.children.length,0);assert.equal(f.containerB.children.length,0);
 });
});
