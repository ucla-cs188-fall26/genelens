import React,{forwardRef,useLayoutEffect,useRef} from 'react';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';

// Actual presenter/chooser/line hooks and THREE nodes. Only HTML portal/layout
// is adapted: controlled intrinsic dimensions are not native overlap/AT proof.
const require=createRequire(import.meta.url);let serial=0;
export async function createMountedAnnotationPresenter(){
 const hosts=new Set(),compiled=new Map();
 const content=value=>Array.isArray(value)?value.map(content).join(''):React.isValidElement(value)?content(value.props.children):value==null?'':String(value);
 const Host=forwardRef(function Host({tag,...props},ref){
  const stable=useRef(null);if(!stable.current)stable.current={offsetWidth:120,offsetHeight:28,style:{},getBoundingClientRect:()=>({left:0,top:0,right:120,bottom:28,width:120,height:28})};
  const node=stable.current;node.tag=tag;node.props=props;
  useLayoutEffect(()=>{hosts.add(node);return()=>hosts.delete(node);},[]);
  useLayoutEffect(()=>{if(typeof ref==='function'){const cleanup=ref(node);return()=>{if(typeof cleanup==='function')cleanup();else ref(null);};}if(ref)ref.current=node;return()=>{if(ref)ref.current=null;};},[ref]);
  return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));
 });
 const native=(type,props,...children)=>typeof type==='string'&&!['group','mesh','sphereGeometry','meshBasicMaterial','primitive'].includes(type)?React.createElement(Host,{...props,tag:type},...children):React.createElement(type,props,...children);
 const key='__annotationPresenter'+(++serial),previous=globalThis[key];globalThis[key]=native;
 async function compile(url){
  if(compiled.has(url.href))return compiled.get(url.href);
  const pending=(async()=>{let source=await readFile(url,'utf8');for(const [whole,binding,,specifier]of [...source.matchAll(/^import (.+?) from (['"])([^'"]+)\2;/gm)]){const target=specifier.startsWith('.')?new URL(specifier,url):null,href=target?.pathname.endsWith('.jsx')?await compile(target):target?.href??pathToFileURL(require.resolve(specifier)).href;source=source.replace(whole,`import ${binding} from ${JSON.stringify(href)};`);}source+=`\nconst native=globalThis[${JSON.stringify(key)}];`;return 'data:text/javascript;base64,'+Buffer.from((await transform(source,{loader:'jsx',format:'esm',jsxFactory:'native',jsxFragment:'React.Fragment'})).code).toString('base64')+'#annotation-presenter-'+(++serial);})();compiled.set(url.href,pending);return pending;
 }
 try{
  const {SceneAnnotations}=await import(await compile(new URL('../../src/SceneAnnotations.jsx',import.meta.url)));
  const Html=({children,...props})=>React.createElement(Host,{tag:'div',...props},children);
  const Component=props=>React.createElement(SceneAnnotations,{...props,Html});
  return {Component,nodes:()=>[...hosts].map(node=>({type:node.tag,props:node.props,children:[content(node.props.children)]}))};
 }finally{if(previous===undefined)delete globalThis[key];else globalThis[key]=previous;}
}
