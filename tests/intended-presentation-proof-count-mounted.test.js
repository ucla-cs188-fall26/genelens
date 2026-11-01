import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
import {queuedShiftedEditFixture} from './helpers/intended-edit-fixture.js';

// Count entry to the actual complete proof, without replacing any validation
// or output. Html/Line/native host are renderer adapters, not layout/GPU proof.
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');
const proofKey=Symbol.for('biolens.presentation-proof-count'),hostKey=Symbol.for('biolens.presentation-proof-host');
const nativeNodes=new Set();
function Host({tag,children,...props}){
 const ref=useRef(null);
 if(!ref.current)ref.current=Object.assign(new EventTarget(),{isConnected:true});
 useLayoutEffect(()=>{const node=ref.current;node.tag=tag;node.props={...props,children};nativeNodes.add(node);return()=>nativeNodes.delete(node);});
 useLayoutEffect(()=>{if(props.ref)props.ref.current=ref.current;return()=>{if(props.ref)props.ref.current=null;};},[props.ref]);
 return React.createElement(React.Fragment,null,children);
}
globalThis[hostKey]=(tag,props,...children)=>React.createElement(typeof tag==='string'?Host:tag,typeof tag==='string'?{...props,tag}:props,...children);
const reactURL=pathToFileURL(require.resolve('react')).href;
const data=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const proxy=data(`import React from ${JSON.stringify(reactURL)};export * from ${JSON.stringify(reactURL)};export default {...React,createElement:globalThis[Symbol.for('biolens.presentation-proof-host')]};`);
const adapt=url=>data(Buffer.from(url.split(',')[1],'base64').toString().split(JSON.stringify(reactURL)).join(JSON.stringify(proxy)));
const projectionURL=new URL('../shared/edit-presentation-projection.js',import.meta.url);
const actualProjection=await actualJsxCompiler()(projectionURL);
const source=Buffer.from(actualProjection.split(',')[1],'base64').toString();
const declaration=parse(source,{sourceType:'module'}).program.body.find(node=>node.type==='FunctionDeclaration'&&node.id.name==='projectIntendedEdit');
assert.ok(declaration,'instrument exactly the real full validator function');
const at=declaration.body.start+1;
const counted=data(source.slice(0,at)+`globalThis[Symbol.for('biolens.presentation-proof-count')]++;`+source.slice(at));
const insetURL=new URL('../src/IntendedWorkingContext.js',import.meta.url);
const aliases=new Map([
 [projectionURL.href,counted],
 [insetURL.href,adapt(await actualJsxCompiler()(insetURL))],
 [new URL('../src/StableLine.jsx',import.meta.url).href,'data:text/javascript,export default "preview-line";'],
 [new URL('../src/ScenePresentationContext.jsx',import.meta.url).href,'data:text/javascript,export const Html="preview-html",SceneViewInformation="preview-view-information";'],
]);
const compiler=actualJsxCompiler({aliases});
const Scene=(await import(adapt(await compiler(new URL('../src/SceneEditPreview.jsx',import.meta.url))))).default;
const Tracks=(await import(adapt(await compiler(new URL('../src/SequenceTracks.jsx',import.meta.url))))).default;
for(const [name,Component] of [['scene',Scene],['tracks',Tracks]])test(`${name}: one full proof supplies both nonspatial geometry and the actual intended inset`,async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot({width:20,height:20}),f=queuedShiftedEditFixture('+');
 try{
  await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  globalThis[proofKey]=0;
  await act(async()=>root.render(React.createElement(Component,{intendedEdit:f.intendedEdit,state:f.state,view:f.view,level:'sequence',strand:'+',data:{...f.state,tracks:[]},onSelect(){},onHover(){},onRange(){},onZoom(){},peers:[]})));
  assert.equal([...nativeNodes].filter(node=>node.props['aria-label']==='Intended working-context preview').length,1,'real inset remains rendered');
  assert.equal(globalThis[proofKey],1,'do not repeat the complete descriptor/body/owner proof for the inset branch');
 }finally{await act(async()=>root.unmount());globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});
