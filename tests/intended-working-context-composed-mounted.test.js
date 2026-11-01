import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useRef,useState} from 'react';
import {createRoot} from '@react-three/fiber';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
import {queuedShiftedEditFixture} from './helpers/intended-edit-fixture.js';
import {useEditFeedback} from '../src/use-edit-feedback.js';
import {withEditStatus} from '../shared/edit-operation-descriptor.js';
import {acceptEditorDraft,editorDraftOrigin} from '../shared/accept-editor-draft.js';

// Native-host adapter only. Real leaf functions, hooks, projection and inset
// execute; Html/Line are symbolic renderer boundaries, not browser/GPU proof.
const nodes=new Set();
function Host({tag,children,...props}){
 const ref=useRef(null);
 if(!ref.current)ref.current=Object.assign(new EventTarget(),{isConnected:true});
 useLayoutEffect(()=>{const node=ref.current;node.tag=tag;node.props={...props,children};nodes.add(node);return()=>nodes.delete(node);});
 useLayoutEffect(()=>{const target=props.ref;if(typeof target==='function')target(ref.current);else if(target)target.current=ref.current;return()=>{if(typeof target==='function')target(null);else if(target)target.current=null;};},[props.ref]);
 return React.createElement(React.Fragment,null,children);
}
const native=(tag,props,...children)=>React.createElement(typeof tag==='string'?Host:tag,typeof tag==='string'?{...props,tag}:props,...children);
const key=Symbol.for('biolens.intended-context.native-host');
globalThis[key]=native;
const require=createRequire(import.meta.url),reactURL=pathToFileURL(require.resolve('react')).href;
const proxy='data:text/javascript;base64,'+Buffer.from(`import React from ${JSON.stringify(reactURL)};export * from ${JSON.stringify(reactURL)};export default {...React,createElement:globalThis[Symbol.for('biolens.intended-context.native-host')]};`).toString('base64');
const insetURL=new URL('../src/IntendedWorkingContext.js',import.meta.url);
// The shared inset uses React.createElement rather than JSX; compile its REAL
// body separately so its native tags receive the same host adaptation.
const inset=await actualJsxCompiler({aliases:new Map([[reactURL,proxy]])})(insetURL);
// actualJsxCompiler resolves package imports directly, so rewrite only the
// canonical React URL in these compiled modules, never a component body.
const adapt=url=>{const text=Buffer.from(url.split(',')[1],'base64').toString();return 'data:text/javascript;base64,'+Buffer.from(text.split(JSON.stringify(reactURL)).join(JSON.stringify(proxy))).toString('base64');};
const aliases=new Map([
 [insetURL.href,adapt(inset)],
 [new URL('../src/StableLine.jsx',import.meta.url).href,'data:text/javascript,export default "preview-line";'],
 [new URL('../src/ScenePresentationContext.jsx',import.meta.url).href,'data:text/javascript,export const Html="preview-html",SceneViewInformation="preview-view-information";'],
]);
const compiler=actualJsxCompiler({aliases});
const Scene=(await import(adapt(await compiler(new URL('../src/SceneEditPreview.jsx',import.meta.url))))).default;
const Tracks=(await import(adapt(await compiler(new URL('../src/SequenceTracks.jsx',import.meta.url))))).default;
const text=value=>Array.isArray(value)?value.map(text).join(''):React.isValidElement(value)?text(value.props.children):value==null?'':String(value);
const insets=()=>[...nodes].filter(node=>node.tag==='section'&&node.props['aria-label']==='Intended working-context preview');

async function fixture(strand,run){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const f=queuedShiftedEditFixture(strand),workspace={id:'work',state:f.state,revision:1};
 let owner={},context={workspaceId:'work',userId:'actor',workspace,isLive:true,canEdit:true},api,clear;
 const sourceSnapshot=JSON.stringify(f.state);
 function View(){
  const [localDraft,setLocalDraft]=useState(null);clear=()=>setLocalDraft(null);
  api=useEditFeedback({owner,readContext:()=>context,acceptDraft:draft=>acceptEditorDraft({origin:editorDraftOrigin(workspace),committed:{origin:editorDraftOrigin(workspace),historyIndex:null},currentWork:workspace,draft,publisher:{invalidateDraft(){}},setDraft:setLocalDraft})});
  // Same accepted-pointer retirement rule as App. This is a composed cohort,
  // not execution of the full App or its authentication implementation.
  const pair=api.intendedEdit,intendedEdit=pair?.draft===localDraft?pair:null;
  return React.createElement(React.Fragment,null,
   React.createElement(Scene,{intendedEdit,state:f.state,view:f.view,strand,level:'sequence'}),
   React.createElement(Tracks,{intendedEdit,state:f.state,view:f.view,strand,data:{...f.state,tracks:[]},onSelect(){},onHover(){},onRange(){},onZoom(){},peers:[]}));
 }
 const root=createRoot({width:20,height:20});
 const render=()=>act(async()=>root.render(React.createElement(View)));
 try{
  await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();
  const descriptor=withEditStatus(f.intendedEdit.descriptor,'local-change');
  await run({descriptor,draft:f.intendedEdit.draft,get api(){return api;},clear,render,retire(){owner={};},deny(){context={...context,canEdit:false};}});
  assert.equal(JSON.stringify(f.state),sourceSnapshot,'presentation must not replace canonical DNA');
 }finally{await act(async()=>root.unmount());globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}

for(const strand of ['+','-'])test(`${strand}: both real composed leaves bind one accepted pair and retire on direct draft-pointer cleanup`,async()=>fixture(strand,async f=>{
 assert.equal(insets().length,0);
 await act(async()=>f.api.publish(f.descriptor));assert.equal(insets().length,0);
 await act(async()=>f.api.acceptDraft(f.draft));
 assert.equal(insets().length,2);
 for(const node of insets()){
  assert.match(text(node.props.children),/2 removed \/ 2 inserted/);
  assert.match(text(node.props.children),/not positioned on acknowledged DNA/);
  const rows=React.Children.toArray(node.props.children).slice(-2);
  assert.match(text(rows[0]),new RegExp(`Before .*${strand==='+'?'CC':'GG'}`));
  assert.match(text(rows[1]),new RegExp(`After .*${strand==='+'?'AA':'TT'}`));
  assert.equal(node.props.style.pointerEvents,'none');
 }
 assert.equal([...nodes].filter(node=>node.tag==='preview-line').length,0);
 await act(async()=>f.clear());
 assert.equal(insets().length,0);assert.equal(f.api.descriptor,f.descriptor,'pointer cleanup preserves the original local explanation; this is not ACK proof');
}));

test('literal retired callbacks and permission retirement cannot revive either composed inset',async()=>fixture('+',async f=>{
 await act(async()=>{f.api.publish(f.descriptor);f.api.acceptDraft(f.draft);});
 assert.equal(insets().length,2);const old=f.api;
 f.retire();await f.render();assert.equal(insets().length,0);
 assert.equal(old.acceptDraft(f.draft),false);assert.equal(old.publish(f.descriptor),false);
 await act(async()=>{f.api.publish(f.descriptor);f.api.acceptDraft(f.draft);});assert.equal(insets().length,2);
 f.deny();await f.render();assert.equal(insets().length,0);
}));
