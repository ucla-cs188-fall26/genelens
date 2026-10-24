import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url),file=new URL('../src/AnnotationManager.jsx',import.meta.url);
const source=await readFile(file,'utf8');
const body=`import {restoredAnnotationTarget} from ${JSON.stringify(new URL('../shared/annotation-restoration.js',import.meta.url).href)};`+source.slice(source.indexOf('export function AnnotationManager(')).replace('return <section className="annotation-manager"','capture(<section className="annotation-manager"').replace(/<\/section>;\r?\n}/,'</section>);return null;\n}');
const {code}=await transform(`import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};let capture;export function setup(fn){capture=fn;}const annotationCoordinates=()=>'';const AnnotationIntervalFields='interval-fields';const AnchoredNoteEditor='note-editor';${body}`,{loader:'jsx',format:'esm'});
const production=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
// Mount the actual manager hooks/row handlers. Child editor semantics are tested
// separately; this does not claim native DOM focus/caret or autosave evidence.
async function mounted(run){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let tree,props={workspaceId:'w',userId:'u',state:{annotations:[{id:'a',kind:'pin',label:'Old unique label',start:1,end:1}],deletedAnnotations:[],view:{}},range:{start:1,end:1},onFocus(){},onAction(){throw Error('Focus/filter must not submit an operation');}};
 const canvas={width:20,height:20},root=createRoot(canvas);production.setup(value=>{tree=value;});
 function nodes(){const result=[];function visit(node){if(!node||typeof node!=='object')return;result.push(node);for(const child of [node.props?.children].flat(Infinity))visit(child);}visit(tree);return result;}
 const find=predicate=>nodes().find(predicate),row=()=>find(node=>node.type==='article'),search=()=>find(node=>node.props?.['aria-label']==='Search annotations');
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(production.AnnotationManager,props)));};
 const query=async value=>act(async()=>search().props.onChange({target:{value}}));
 const focus=async(expand=false)=>act(async()=>{row().props.onFocusCapture();if(expand)find(node=>node.type==='button'&&node.props.children==='Edit details')?.props.onClick();});
 const saved=async label=>render({state:{...props.state,annotations:[{...props.state.annotations[0],label}]}});
 const blur=async({inside=false,destination=null}={})=>act(async()=>row().props.onBlurCapture({currentTarget:{contains:target=>inside&&target===destination},relatedTarget:destination}));
 const managerFocus=async inside=>act(async()=>tree.props.onFocusCapture({target:{closest:()=>inside?{}:null}}));
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({row,search,nodes,render,query,focus,saved,blur,managerFocus});}
 finally{await act(async()=>root.unmount());globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}
test('focused manager row retains stable child identity when accepted label no longer matches',()=>mounted(async f=>{
 await f.query('Old unique');await f.focus(true);const key=f.row().key,editor=f.nodes().find(n=>n.type==='note-editor');
 await f.saved('Renamed outside filter');assert.equal(f.row().key,key);
 const current=f.nodes().find(n=>n.type==='note-editor');assert.equal(current.type,editor.type);assert.equal(current.key,editor.key);
 assert.equal(current.props.workspaceId,'w');assert.equal(current.props.userId,'u');assert.equal(current.props.annotation.label,'Renamed outside filter');
 assert.ok(f.nodes().some(n=>n.type==='p'&&n.props.children==='This open annotation is outside the current roster page or filter. Its editor remains open.'));
 assert.equal(f.nodes().some(n=>n.type==='p'&&String(n.props.children).includes('until you leave this row or change the search')),false);
}));
test('row descendant focus including conflict/retry controls retains row until deliberate exit',()=>mounted(async f=>{
 await f.query('Old unique');await f.focus();await f.saved('Remote different label');
 const control={isConnected:true};await f.blur({inside:true,destination:control});assert.ok(f.row());
 await f.blur({destination:{isConnected:true}});assert.equal(f.row(),undefined);
 assert.ok(f.nodes().some(n=>n.props?.role==='status'&&String(n.props.children).includes('Editing finished')));
}));
test('deliberate query changes release retention and apply the new filter',()=>mounted(async f=>{
 await f.query('Old unique');await f.focus();await f.saved('Different label');assert.ok(f.row());
 await f.query('Absent');assert.equal(f.row(),undefined);await f.query('Different');assert.ok(f.row());
}));

test('outside focus releases a filtered row even when a disappearing control delivered no blur',()=>mounted(async f=>{
 await f.query('Old unique');await f.focus();await f.saved('Remote changed label');
 const retained=f.row();assert.ok(retained);
 // Descendant focus must not interrupt editing or discard conflict controls.
 await f.managerFocus(true);assert.equal(f.row().key,retained.key);
 // Model the missing-blur path explicitly, not a fabricated successful blur.
 await f.managerFocus(false);assert.equal(f.row(),undefined);
 assert.ok(f.nodes().some(n=>n.props?.role==='status'&&String(n.props.children).includes('Editing finished')));
 await f.query('Remote changed');assert.ok(f.row());
}));
test('retention never transfers across account/workspace or removed annotation',()=>mounted(async f=>{
 await f.query('Old unique');await f.focus();await f.saved('Different label');
 await f.render({workspaceId:'other'});assert.equal(f.row(),undefined);
 await f.query('Different');await f.focus();await f.render({state:{annotations:[],deletedAnnotations:[],view:{}}});assert.equal(f.row(),undefined);
 assert.ok(f.nodes().some(n=>n.props?.role==='status'&&String(n.props.children).includes('no longer available')));
}));
test('filtered row exit falls back to search only when a connected destination is absent',()=>mounted(async f=>{
 const priorDocument=globalThis.document,body={isConnected:true};let focused=0;
 globalThis.document={body,activeElement:body};
 try{
  f.search().props.ref.current={isConnected:true,focus(){focused++;}};
  await f.query('Old unique');await f.focus();await f.saved('Different label');
  await f.blur({destination:{isConnected:true,focus(){},closest(){return null;}}});assert.equal(focused,0);
  await f.query('Different');await f.focus();await f.saved('Another label');
  await f.blur();assert.equal(focused,1);
 }finally{if(priorDocument===undefined)delete globalThis.document;else globalThis.document=priorDocument;}
}));
test('disabled fieldset descendants cannot suppress the safe search fallback',()=>mounted(async f=>{
 const priorDocument=globalThis.document,body={isConnected:true};let focused=0;
 globalThis.document={body,activeElement:body};
 try{
  f.search().props.ref.current={isConnected:true,focus(){focused++;}};
  await f.query('Old unique');await f.focus();await f.saved('Different label');
  await f.blur({destination:{isConnected:true,focus(){throw Error('Disabled destination must not be focused');},matches:selector=>selector===':disabled'}});assert.equal(focused,1);
 }finally{if(priorDocument===undefined)delete globalThis.document;else globalThis.document=priorDocument;}
}));
