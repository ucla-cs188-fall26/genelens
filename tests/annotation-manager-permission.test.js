import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url),source=await readFile(new URL('../src/AnnotationManager.jsx',import.meta.url),'utf8');
const body=`import {restoredAnnotationTarget} from ${JSON.stringify(new URL('../shared/annotation-restoration.js',import.meta.url).href)};`+source.slice(source.indexOf('export function AnnotationManager(')).replace('return <section className="annotation-manager"','capture(<section className="annotation-manager"').replace(/<\/section>;\r?\n}/,'</section>);return null;\n}');
const {code}=await transform(`import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};let capture;export function setup(fn){capture=fn;}const annotationCoordinates=()=>'';const AnnotationIntervalFields='test-annotation-interval-fields';const AnchoredNoteEditor='test-anchored-note-editor';${body}`,{loader:'jsx',format:'esm'});
const production=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
test('mounted read-only manager blocks all mutation callbacks while retaining inspection and deleted-target search',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let tree;production.setup(value=>tree=value);const calls=[],focus=[],notes=[],canvas={width:20,height:20},root=createRoot(canvas);
 const all=()=>{const nodes=[];function visit(node){if(!node||typeof node!=='object')return;nodes.push(node);for(const child of [node.props?.children].flat(Infinity))visit(child);}visit(tree);return nodes;};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(production.AnnotationManager,{state:{annotations:[{id:'a',label:'Note',kind:'pin',start:0,end:0}],deletedAnnotations:[{id:'b',label:'Deleted',mappingStatus:'deleted-target'}],view:{}},range:{start:2,end:5},readOnly:true,onAction:(...args)=>calls.push(args),onFocus:(...args)=>focus.push(args),onEditNote:id=>notes.push(id),onError:error=>{throw error;}})));
  await act(async()=>all().find(node=>node.props?.type==='checkbox').props.onChange({target:{checked:true}}));
  assert.equal(all().filter(node=>node.type==='article').length,2);
  let inspectedEditors=0;
  for(const id of ['a','b']){
   for(const editor of all().filter(n=>n.type==='test-anchored-note-editor'))editor.props.registerDraftGuard(()=>({status:'clean'}));
   const row=all().find(n=>n.type==='article'&&n.key===id),children=[];
   function visit(n){if(!n||typeof n!=='object')return;children.push(n);for(const c of [n.props?.children].flat(Infinity))visit(c);}visit(row);
   await act(async()=>children.find(n=>n.type==='button'&&n.props.children==='Edit details').props.onClick());
   const editors=all().filter(node=>node.type==='test-anchored-note-editor');assert.equal(editors.length,1);inspectedEditors++;
   for(const editor of editors){assert.equal(editor.props.readOnly,true);assert.equal(editor.props.compact,true);}
   for(const node of all()){
    if(node.type==='button'&&node.props.title){if(node.props.children===(id==='a'?'Note':'Deleted'))await act(async()=>node.props.onClick({ctrlKey:false}));continue;}
    if(node.type==='button'&&['Edit annotation text','Resolve','Reopen','Hide','Show','Delete','Reanchor to current selection','Restore','Restore at current selection'].includes(node.props.children)){assert.equal(node.props.disabled,true);await act(async()=>node.props.onClick());}
    if(node.props?.['aria-label']?.startsWith('Rename annotation')){assert.equal(node.props.disabled,true);await act(async()=>node.props.onBlur({target:{value:'Changed'}}));}
    if(node.props?.type==='color'){assert.equal(node.props.disabled,true);await act(async()=>node.props.onChange({target:{value:'#ffffff'}}));}
   }
  }
  assert.equal(inspectedEditors,2);
  assert.deepEqual(calls,[]);assert.deepEqual(notes,[]);assert.equal(focus.length,2);
 }finally{await act(async()=>root.unmount());globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});

test('real manager forwards endpoint draft ownership, independent live provenance and permissions to interval controls',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let tree;production.setup(value=>tree=value);const canvas={width:20,height:20},root=createRoot(canvas);
 function interval(node){if(!node||typeof node!=='object')return null;if(node.type==='test-annotation-interval-fields')return node;for(const child of [node.props?.children].flat(Infinity)){const found=interval(child);if(found)return found;}return null;}
 const annotation={id:'interval-a',kind:'highlight',label:'Interval',start:20,end:30};
 const props={workspaceId:'workspace-A',userId:'user-A',state:{annotations:[annotation],deletedAnnotations:[],view:{}},range:{start:0,end:1},onAction(){},onFocus(){},onError(){}};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  for(const flags of [{readOnly:false,isLive:true},{readOnly:true,isLive:true},{readOnly:true,isLive:false}]){
   await act(async()=>root.render(React.createElement(production.AnnotationManager,{...props,...flags})));
   function nodes(node){return !node||typeof node!=='object'?[]:[node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
   await act(async()=>nodes(tree).find(n=>n.type==='button'&&n.props.children==='Edit details').props.onClick());
   const child=interval(tree);assert.ok(child,'Interval fixture must instantiate the actual manager interval leaf');
   assert.equal(child.props.workspaceId,'workspace-A');assert.equal(child.props.userId,'user-A');
   assert.equal(child.props.annotation,annotation);assert.equal(child.props.readOnly,flags.readOnly);assert.equal(child.props.isLive,flags.isLive);
   assert.equal(child.key,'endpoints:'+JSON.stringify(['user-A','workspace-A','interval-a']));
   const article=tree.props.children.flat(Infinity).find(node=>node?.type==='article');
   const note=nodes(article).find(node=>node?.type==='test-anchored-note-editor');
   assert.equal(note.key,'note:'+JSON.stringify(['user-A','workspace-A','interval-a']));assert.notEqual(note.key,child.key,'Sibling editor presentation keys must be unique without changing persistence identity');
  }
 }finally{await act(async()=>root.unmount());globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});
