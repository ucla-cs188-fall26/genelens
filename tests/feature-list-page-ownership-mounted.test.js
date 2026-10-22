import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useRef,useLayoutEffect,forwardRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';

// Complete actual component/hooks. Native host adapter is not browser/AT proof.
const require=createRequire(import.meta.url);let serial=0;
const dataset=count=>({genome:'custom',chrom:'features',start:0,overlays:{},tracks:[{id:'source-A',label:'Original source',kind:'custom',features:Array.from({length:count},(_,i)=>({id:'original-'+i,name:'Record '+i,start:i,end:i+1}))}]});
async function fixture(run){
 const prior={act:globalThis.IS_REACT_ACT_ENVIRONMENT,host:globalThis.__featurePageHost},nodes=new Set(),selected=[];let root;
 const Host=forwardRef(function Host({tag,...props},ref){const stable=useRef({});const node=stable.current;node.tag=tag;node.props=props;useLayoutEffect(()=>{nodes.add(node);return()=>nodes.delete(node);},[]);useLayoutEffect(()=>{if(typeof ref==='function'){ref(node);return()=>ref(null);}if(ref){ref.current=node;return()=>{ref.current=null;};}},[ref]);return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));});
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.__featurePageHost=(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children);
 try{
  const url=new URL('../src/FeatureList.jsx',import.meta.url);let source=await readFile(url,'utf8');source=source.replace(/from ['"]([^'"]+)['"]/g,(_,name)=>`from ${JSON.stringify(name.startsWith('.')?new URL(name,url).href:pathToFileURL(require.resolve(name)).href)}`);source+='\nconst host=globalThis.__featurePageHost;';
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'host',jsxFragment:'React.Fragment'}),{FeatureList}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#feature-page-'+(++serial));
  root=createRoot({width:20,height:20});await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const data=dataset(101),original=structuredClone(data);let props={data,view:{center:100,span:220},onSelect:(...args)=>selected.push(args)};
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(FeatureList,props)));};
  const text=value=>Array.isArray(value)?value.map(text).join(''):React.isValidElement(value)?text(value.props.children):value==null?'':String(value);
  const button=name=>[...nodes].find(node=>node.tag==='button'&&text(node.props.children)===name),rows=()=>[...nodes].filter(node=>node.tag==='li'),copy=()=>[...nodes].filter(node=>node.tag==='p').map(node=>text(node.props.children)).join('\n');
  const next=async()=>{const action=button('Next records').props.onClick;await act(async()=>action());};
  await render({});await run({render,button,rows,copy,next,selected,data,nodes,text,unmount:async()=>{await act(async()=>root.unmount());root=null;}});assert.deepEqual(data,original,'display paging does not alter original evidence');
 }finally{if(root)await act(async()=>root.unmount());for(const[key,value]of Object.entries({IS_REACT_ACT_ENVIRONMENT:prior.act,__featurePageHost:prior.host})){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
}

test('actual page3 inventory clamps to available original records after shrink and empty updates',()=>fixture(async f=>{
 await f.next();await f.next();assert.equal(f.rows().length,1);assert.match(f.copy(),/101 loaded records in view\. Page 3\./);
 await f.render({data:dataset(1)});assert.equal(f.rows().length,1,'available original record must not disappear behind stale page3');assert.match(f.copy(),/1 loaded records in view\. Page 1\./);assert.equal(f.button('Previous records').props.disabled,true);assert.equal(f.button('Next records').props.disabled,true);
 const recordButton=[...f.nodes].find(node=>node.tag==='button'&&f.text(node.props.children).startsWith('Record 0 ·'));assert.ok(recordButton);await act(async()=>recordButton.props.onClick({ctrlKey:false}));assert.equal(f.selected.length,1);assert.equal(f.selected[0][0].id,'original-0');assert.deepEqual(f.selected[0][1],{zoom:false});
 await f.render({data:dataset(0)});assert.equal(f.rows().length,0);assert.match(f.copy(),/0 loaded records in view\. Page 1\./);assert.equal(f.button('Previous records').props.disabled,true);assert.equal(f.button('Next records').props.disabled,true);
 await f.render({data:dataset(101)});assert.equal(f.rows().length,50);assert.match(f.copy(),/Page 1\./,'growth must not revive an obsolete pre-shrink page');
}));

test('valid page survives growth and unchanged presentation while source-view shrink remains valid',()=>fixture(async f=>{
 await f.next();assert.match(f.copy(),/Page 2\./);await f.render({data:dataset(151)});assert.match(f.copy(),/151 loaded records in view\. Page 2\./);assert.equal(f.rows().length,50);
 await f.render({});assert.match(f.copy(),/Page 2\./);
 await f.render({view:{center:0.5,span:1}});assert.equal(f.rows().length,1);assert.match(f.copy(),/1 loaded records in view\. Page 1\./);assert.deepEqual(f.selected,[]);
}));

test('literal retired pagination functions cannot mutate replacement source or view even on ABA',()=>fixture(async f=>{
 const retired=f.button('Next records').props.onClick;await f.render({data:{...dataset(101),chrom:'replacement'}});await act(async()=>retired());assert.match(f.copy(),/Page 1\./);
 await f.render({data:f.data});await act(async()=>retired());assert.match(f.copy(),/Page 1\./,'ABA does not revive retired source closure');
 const beforeView=f.button('Next records').props.onClick;await f.render({view:{center:1,span:2}});await act(async()=>beforeView());assert.match(f.copy(),/Page 1\./);assert.equal(f.rows().length,2);assert.deepEqual(f.selected,[]);
 const beforeUnmount=f.button('Next records').props.onClick;await f.unmount();await act(async()=>beforeUnmount());assert.equal(f.nodes.size,0);
}));
