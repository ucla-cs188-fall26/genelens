import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';

const require=createRequire(import.meta.url);
const source=await readFile(new URL('../src/AnnotationManager.jsx',import.meta.url),'utf8');
const body=`import {restoredAnnotationTarget} from ${JSON.stringify(new URL('../shared/annotation-restoration.js',import.meta.url).href)};`+
 source.slice(source.indexOf('export function AnnotationManager('))
 .replace('return <section className="annotation-manager"','capture(<section className="annotation-manager"')
 .replace(/<\/section>;\r?\n}/,'</section>);return null;\n}');
const {code}=await transform(`import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};
let capture;export function setup(fn){capture=fn;}
const annotationCoordinates=()=>'';
const AnnotationIntervalFields='interval-fields';const AnchoredNoteEditor='note-editor';
${body}`,{loader:'jsx',format:'esm'});
const actual=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

// Actual manager hooks and returned child elements; child editor bodies are not
// mounted here. Composed draft/focus controls are required before product freeze.
async function fixture(run){
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let tree;
 actual.setup(value=>{tree=value;});
 const calls=[],annotations=Array.from({length:51},(_,i)=>({id:`a${i}`,kind:'text',label:`Annotation ${i+1}`,start:i,end:i+1}));
 const state={genome:'custom',chrom:'construct',sequence:'A'.repeat(100),view:{strand:'+'},annotations,deletedAnnotations:[]};
 const canvas={width:20,height:20},root=createRoot(canvas);
 const nodes=()=>{const result=[];function visit(node){if(!node||typeof node!=='object')return;result.push(node);for(const child of [node.props?.children].flat(Infinity))visit(child);}visit(tree);return result;};
 let props={state,workspaceId:'w',userId:'u',range:{start:1,end:2},onFocus:(...args)=>calls.push(args),onAction(){throw Error('Presentation must not mutate');}};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(actual.AnnotationManager,props)));};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await render({});
  await run({nodes,calls,annotations,render});
 }finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}

test('complete 51-row input does not eagerly construct every row editor',()=>fixture(async f=>{
 assert.equal(f.annotations.length,51);
 assert.ok(f.nodes().filter(n=>n.type==='note-editor').length<=1,'compact roster must not eagerly mount all note editors');
 assert.ok(f.nodes().filter(n=>n.type==='article').length<=50,'roster page remains bounded without truncating original input');
 assert.equal(f.annotations.at(-1).id,'a50');
}));

test('missing, dirty, throwing or reentrant child guard never closes current editor',()=>fixture(async f=>{
 const button=label=>f.nodes().find(n=>n.type==='button'&&n.props.children===label);
 await act(async()=>button('Edit details').props.onClick());
 const note=f.nodes().find(n=>n.type==='note-editor'),endpoint=f.nodes().find(n=>n.type==='interval-fields');
 const close=button('Close details').props.onClick;
 await act(async()=>close());assert.ok(button('Close details'),'missing registrations refuse');
 const clean=()=>({status:'clean'});endpoint.props.registerDraftGuard(clean);
 for(const read of [()=>({status:'dirty'}),()=>{throw Error('Private failure');},()=>{endpoint.props.registerDraftGuard(clean);return {status:'clean'};}]){
  note.props.registerDraftGuard(read);await act(async()=>close());assert.ok(button('Close details'));
 }
 note.props.registerDraftGuard(clean);await act(async()=>close());assert.equal(button('Close details'),undefined);
}));

test('expanded row remains mounted outside filter/page and stale roster callbacks retire on actor ABA',()=>fixture(async f=>{
 const buttons=label=>f.nodes().filter(n=>n.type==='button'&&n.props.children===label);
 await act(async()=>buttons('Edit details')[0].props.onClick());const note=f.nodes().find(n=>n.type==='note-editor');
 await act(async()=>buttons('Next annotations')[0].props.onClick());assert.equal(f.nodes().find(n=>n.type==='note-editor').key,note.key);
 assert.ok(f.nodes().some(n=>n.type==='article'&&n.key==='a50'));
 const search=f.nodes().find(n=>n.props?.['aria-label']==='Search annotations');
 await act(async()=>search.props.onChange({target:{value:'Absent'}}));assert.equal(f.nodes().find(n=>n.type==='note-editor').key,note.key);
 const oldFrame=buttons('Frame')[0].props.onClick,oldEdit=buttons('Edit details')[0].props.onClick;
 await f.render({userId:'b'});await f.render({userId:'u'});await act(async()=>{oldFrame();oldEdit();});
 assert.deepEqual(f.calls,[]);assert.equal(f.nodes().find(n=>n.type==='note-editor'),undefined);
}));

test('explicit Frame action uses original annotation with zoom true without modifier chord',()=>fixture(async f=>{
 const frame=f.nodes().find(n=>n.type==='button'&&(n.props.children==='Frame'||n.props['aria-label']==='Frame Annotation 1'));
 assert.ok(frame,'framing must have an explicit visible action');
 await act(async()=>frame.props.onClick({ctrlKey:false,metaKey:false}));
 assert.deepEqual(f.calls,[[f.annotations[0],{zoom:true}]]);
}));

test('native focus before click must not remove search or refusal feedback above the intended row',()=>fixture(async f=>{
 const search=f.nodes().find(node=>node.props?.['aria-label']==='Search annotations');await act(async()=>search.props.onChange({target:{value:'Annotation 1'}}));
 const message=copy=>f.nodes().find(node=>node.type==='p'&&node.props.role==='status'&&node.props.children===copy),searchCopy='Search updated; matching annotations are shown.';
 assert.ok(message(searchCopy));let row=f.nodes().find(node=>node.type==='article'&&node.key==='a0');await act(async()=>row.props.onFocusCapture({}));assert.ok(message(searchCopy),'focus must not remove an above-row feedback paragraph before the subsequent click');
 const button=copy=>f.nodes().find(node=>node.type==='button'&&node.props.children===copy);await act(async()=>button('Edit details').props.onClick());const note=f.nodes().find(node=>node.type==='note-editor'),endpoint=f.nodes().find(node=>node.type==='interval-fields');note.props.registerDraftGuard(()=>({status:'dirty'}));endpoint.props.registerDraftGuard(()=>({status:'clean'}));await act(async()=>button('Close details').props.onClick());
 const warning='Keep this annotation open. Save, retry, review or discard its local draft before closing or editing another annotation.';assert.ok(message(warning));row=f.nodes().find(node=>node.type==='article'&&node.key==='a9');await act(async()=>row.props.onFocusCapture({}));assert.ok(message(warning),'focus does not clear a refusal that has not been resolved');
}));

test('refocusing retained off-filter editor keeps its truthful above-close disclosure stable',()=>fixture(async f=>{
 const button=copy=>f.nodes().find(node=>node.type==='button'&&node.props.children===copy);await act(async()=>button('Next annotations').props.onClick());await act(async()=>button('Edit details').props.onClick());const search=f.nodes().find(node=>node.props?.['aria-label']==='Search annotations');await act(async()=>search.props.onChange({target:{value:'Annotation 1'}}));
 const outside=()=>f.nodes().find(node=>node.type==='p'&&node.props.role==='status'&&node.props.children==='This open annotation is outside the current roster page or filter. Its editor remains open.');assert.ok(outside());const tail=f.nodes().find(node=>node.type==='article'&&node.key==='a50');await act(async()=>tail.props.onFocusCapture({}));assert.ok(outside(),'focus-only retention cannot remove the paragraph above Close details before click');
}));

test('off-filter input focus does not insert an obsolete explanation before the note field',()=>fixture(async f=>{
 const button=copy=>f.nodes().find(node=>node.type==='button'&&node.props.children===copy);await act(async()=>button('Next annotations').props.onClick());await act(async()=>button('Edit details').props.onClick());const search=f.nodes().find(node=>node.props?.['aria-label']==='Search annotations');await act(async()=>search.props.onChange({target:{value:'Annotation 1'}}));const tail=f.nodes().find(node=>node.type==='article'&&node.key==='a50');await act(async()=>tail.props.onFocusCapture({}));assert.equal(f.nodes().some(node=>node.type==='p'&&String(node.props.children).includes('until you leave this row or change the search')),false,'retained editor does not disappear on leaving; focus must not insert misleading copy above input');
}));

test('retained editor blur does not replace unresolved feedback before the destination click',()=>fixture(async f=>{
 const button=copy=>f.nodes().find(node=>node.type==='button'&&node.props.children===copy);await act(async()=>button('Next annotations').props.onClick());await act(async()=>button('Edit details').props.onClick());const search=f.nodes().find(node=>node.props?.['aria-label']==='Search annotations');await act(async()=>search.props.onChange({target:{value:'Annotation 1'}}));let tail=f.nodes().find(node=>node.type==='article'&&node.key==='a50');await act(async()=>tail.props.onFocusCapture({}));f.nodes().find(node=>node.type==='note-editor').props.registerDraftGuard(()=>({status:'dirty'}));f.nodes().find(node=>node.type==='interval-fields').props.registerDraftGuard(()=>({status:'clean'}));await act(async()=>button('Close details').props.onClick());const warning='Keep this annotation open. Save, retry, review or discard its local draft before closing or editing another annotation.';assert.ok(f.nodes().some(node=>node.type==='p'&&node.props.children===warning));tail=f.nodes().find(node=>node.type==='article'&&node.key==='a50');await act(async()=>tail.props.onBlurCapture({currentTarget:{contains:()=>false},relatedTarget:{}}));assert.ok(f.nodes().some(node=>node.type==='p'&&node.props.children===warning),'retained draft is not finished by blur; unresolved guidance stays stable until deliberate action');
}));

test('temporary nonexpanded row exit still ends filter retention and gives the original guidance',async()=>{
 for(const mode of ['blur','outside'])await fixture(async f=>{
  const search=f.nodes().find(node=>node.props?.['aria-label']==='Search annotations');await act(async()=>search.props.onChange({target:{value:'Annotation 1'}}));let row=f.nodes().find(node=>node.type==='article'&&node.key==='a0');await act(async()=>row.props.onFocusCapture({}));await f.render({state:{genome:'custom',chrom:'construct',sequence:'A'.repeat(100),view:{strand:'+'},annotations:f.annotations.map(annotation=>annotation.id==='a0'?{...annotation,label:'Remote hidden'}:annotation),deletedAnnotations:[]}});row=f.nodes().find(node=>node.type==='article'&&node.key==='a0');assert.ok(row);assert.equal(f.nodes().some(node=>node.type==='note-editor'),false);
  if(mode==='blur')await act(async()=>row.props.onBlurCapture({currentTarget:{contains:()=>false},relatedTarget:{isConnected:true,focus(){}}}));else await act(async()=>f.nodes().find(node=>node.type==='section').props.onFocusCapture({target:{closest:()=>null}}));assert.equal(f.nodes().some(node=>node.type==='article'&&node.key==='a0'),false);assert.ok(f.nodes().some(node=>node.type==='p'&&node.props.children==='Editing finished. This annotation no longer matches the search.'));
 });
});

test('permission changes retire old actions without silently removing current owner editor',()=>fixture(async f=>{
 const button=label=>f.nodes().find(n=>n.type==='button'&&n.props.children===label);
 await act(async()=>button('Edit details').props.onClick());const note=f.nodes().find(n=>n.type==='note-editor'),oldClose=button('Close details').props.onClick;
 await f.render({readOnly:true});assert.ok(button('Close details'),'readonly inspection retains current local editor');
 assert.equal(f.nodes().find(n=>n.type==='note-editor').key,note.key);assert.equal(f.nodes().find(n=>n.type==='note-editor').props.readOnly,true);
 await act(async()=>oldClose());assert.ok(button('Close details'),'retired close cannot act through replacement authority');
}));

test('successful Close returns focus to connected opener or search without stealing a new destination',()=>fixture(async f=>{
 const button=label=>f.nodes().find(n=>n.type==='button'&&n.props.children===label),focus=[];
 const body={},doc={body,activeElement:body};
 const search=f.nodes().find(n=>n.props?.['aria-label']==='Search annotations');
 search.props.ref.current={isConnected:true,focus(){focus.push('search');}};
 for(const mode of ['opener','search','new-destination']){
  const oldRef=button('Edit details').props.ref;oldRef({isConnected:true,focus(){throw Error('Old opener must not receive focus');}});
  await act(async()=>button('Edit details').props.onClick());
  for(const child of f.nodes().filter(n=>['note-editor','interval-fields'].includes(n.type)))child.props.registerDraftGuard(()=>({status:'clean'}));
  button('Edit details').props.ref({isConnected:mode!=='search',focus(){focus.push('opener');}});
  oldRef(null);
  const close=button('Close details').props.onClick,node={ownerDocument:doc,isConnected:true};doc.activeElement=node;
  await act(async()=>{close({currentTarget:node});if(mode==='new-destination')doc.activeElement={isConnected:true,focus(){throw Error('Must not steal new focus');}};});
 }
 assert.deepEqual(focus,['opener','search']);
}));
