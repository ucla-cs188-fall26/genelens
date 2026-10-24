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
const {code}=await transform(`import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};let capture;export function setup(fn){capture=fn;}const annotationCoordinates=()=>'';const AnnotationIntervalFields='interval-editor';const AnchoredNoteEditor='note-editor';${body}`,{loader:'jsx',format:'esm'});
const {AnnotationManager,setup}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
async function fixture(run){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let tree,closed=false,context={workspaceId:'A',userId:'u',generation:0,historyIndex:null,sourceKey:'working-A',session:{},canAnnotate:true};
 const errors=[],calls=[],held=[],canvas={width:20,height:20},root=createRoot(canvas);setup(value=>{tree=value;});
 let props={workspaceId:'A',userId:'u',isLive:true,readOnly:false,state:{genome:'custom',chrom:'A',start:1000,sequence:'ACGTACGT',annotations:[{id:'same-id',kind:'highlight',start:1,end:3,label:'Original'}],deletedAnnotations:[],view:{}},range:{start:1,end:3},onFocus(){},onError:error=>errors.push(error),readContext:expected=>({...context,currentIntent:!expected||expected.session===context.session}),onAction(type,payload){let reject;const promise=new Promise((_resolve,fail)=>{reject=fail;});calls.push({type,payload});held.push({promise,reject});return promise;}};
 const find=predicate=>nodes(tree).find(predicate),button=label=>find(node=>node.type==='button'&&node.props.children===label);
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(AnnotationManager,props)));if(!find(n=>n.type==='note-editor'))await act(async()=>button('Edit details')?.props.onClick());};
 const close=async()=>{if(!closed){closed=true;await act(async()=>root.unmount());}};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});
  await run({render,find,button,errors,calls,held,close,get context(){return context;},set context(value){context=value;}});
 }finally{try{await close();for(const request of held)request.reject(Error('fixture cleanup'));await Promise.allSettled(held.map(request=>request.promise));}finally{if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}}
}
test('current rejection remains visible; newer command and query intent suppress only stale global errors',{timeout:10000},()=>fixture(async f=>{
 let first;await act(async()=>{first=f.button('Delete').props.onClick();});assert.deepEqual(f.calls,[{type:'removeAnnotation',payload:{id:'same-id'}}]);
 const error=Error('current durable rejection');await act(async()=>{f.held[0].reject(error);await first;});assert.deepEqual(f.errors,[error]);
 let older,newer;await act(async()=>{older=f.button('Resolve').props.onClick();newer=f.button('Hide').props.onClick();});
 await act(async()=>{f.held[1].reject(Error('older'));await older;});assert.equal(f.errors.length,1);
 const current=Error('latest');await act(async()=>{f.held[2].reject(current);await newer;});assert.deepEqual(f.errors,[error,current]);
 let filtered;await act(async()=>{filtered=f.button('Delete').props.onClick();f.find(node=>node.props?.['aria-label']==='Search annotations').props.onChange({target:{value:'different'}});});
 await act(async()=>{f.held[3].reject(Error('before query'));await filtered;});assert.equal(f.errors.length,2);assert.equal(f.calls.length,4);
}));
test('held failure cannot surface after workspace or account ABA, while original request remains issued once',{timeout:10000},()=>fixture(async f=>{
 let pending;await act(async()=>{pending=f.button('Delete').props.onClick();});const original=f.context;
 f.context={...original,workspaceId:'B',sourceKey:'working-B',session:{}};await f.render({workspaceId:'B'});f.context=original;await f.render({workspaceId:'A'});
 await act(async()=>{f.held[0].reject(Error('old A'));await pending;});assert.deepEqual(f.errors,[]);assert.equal(f.calls.length,1);
 await act(async()=>{pending=f.button('Delete').props.onClick();});f.context={...original,userId:'other',session:{}};await f.render({userId:'other'});f.context=original;await f.render({userId:'u'});
 await act(async()=>{f.held[1].reject(Error('old actor'));await pending;});assert.deepEqual(f.errors,[]);assert.equal(f.calls.length,2);
}));
test('same-turn canonical replay, source, navigation and modal retirement suppress before passive cleanup',{timeout:10000},()=>fixture(async f=>{
 for(const change of [{historyIndex:1},{sourceKey:'changed-DNA'},{generation:1},{session:{}},{canAnnotate:false}]){
  const original=f.context;let pending;await act(async()=>{pending=f.button('Delete').props.onClick();});const index=f.held.length-1;
  // No React render: actual App refs may already have changed at intent time.
  f.context={...original,...change};await act(async()=>{f.held[index].reject(Error('retired'));await pending;});assert.deepEqual(f.errors,[]);f.context=original;
 }
 const retained=f.button('Delete').props.onClick;f.context={...f.context,workspaceId:'B'};const issued=f.calls.length;await act(async()=>retained());assert.equal(f.calls.length,issued);
}));
test('child editor error forwarding adds canonical context without changing child save or current error contracts',{timeout:10000},()=>fixture(async f=>{
 const child=f.find(node=>node.type==='note-editor'),interval=f.find(node=>node.type==='interval-editor');assert.ok(child);assert.ok(interval);
 child.props.onError('current note failure');interval.props.onError('current endpoint failure');assert.deepEqual(f.errors,['current note failure','current endpoint failure']);
 const original=f.context;f.context={...original,workspaceId:'B'};child.props.onError('stale note');interval.props.onError('stale endpoints');assert.equal(f.errors.length,2);f.context=original;
 const call=child.props.onSave({id:'same-id',label:'new label'});assert.deepEqual(f.calls.at(-1),{type:'updateAnnotation',payload:{id:'same-id',label:'new label'}});f.held.at(-1).reject(Error('child owns own failed-draft handling'));await assert.rejects(call,/child owns/);
}));
test('layout unmount retires outstanding manager error delivery and retained controls',{timeout:10000},()=>fixture(async f=>{
 const retained=f.button('Delete').props.onClick;let pending;await act(async()=>{pending=retained();});await f.close();f.held[0].reject(Error('after unmount'));await pending;await retained();assert.equal(f.calls.length,1);assert.deepEqual(f.errors,[]);
}));
