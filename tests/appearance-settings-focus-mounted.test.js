import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useMemo,useImperativeHandle,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {SettingsDestinationProvider} from '../src/settings-destination-context.js';
import {bindWorkspaceMenuCommands} from '../shared/workspace-menu-commands.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');let serial=0;

// Actual menu/settings controller/disclosure hooks and callback refs. Controlled
// hosts establish ordering and ownership, not browser focus/keyboard acceptance.
async function fixture(run){
 const key='__appearanceFocus'+(++serial),priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT,priorDocument=globalThis.document,nodes=new Set(),focuses=[],calls=[];let root;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.document={activeElement:{},addEventListener(){},removeEventListener(){}};
 const text=value=>value==null?'':typeof value==='string'?value:Array.isArray(value)?value.map(text).join(''):text(value.props?.children);
 const Host=React.forwardRef(function Host({tag,...props},ref){const node=useMemo(()=>({tag,isConnected:true,open:false,focus(){const view=[...nodes].find(item=>item.tag==='details'&&text(item.props.children).startsWith('View'));assert.equal(view?.open,true,'View disclosure must open before exact field focus');focuses.push(this);}}),[]);node.props=props;useImperativeHandle(ref,()=>node,[node]);useLayoutEffect(()=>{nodes.add(node);return()=>{nodes.delete(node);node.isConnected=false;};},[]);return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));});
 const native=(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children),adapt=node=>{if(!React.isValidElement(node))return node;const children=React.Children.map(node.props.children,adapt);return typeof node.type==='string'?native(node.type,node.props,children):React.cloneElement(node,{},children);};globalThis[key]={native,adapt};
 const rebase=(source,url)=>source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>path==='lucide-react'?'const '+binding.replace(/[{}]/g,'').split(',').map(name=>name.trim()+'=()=>null').join(',')+';':`import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)};`);
 try{
  const chromeURL=new URL('../src/StudioChrome.jsx',import.meta.url),chrome=await transform(rebase(await readFile(chromeURL,'utf8'),chromeURL)+`\nconst native=globalThis.${key}.native;`,{loader:'jsx',format:'esm',jsxFactory:'native'}),chromeData='data:text/javascript;base64,'+Buffer.from(chrome.code).toString('base64');
  const url=new URL('../src/WorkspaceMenubar.jsx',import.meta.url);let source=await readFile(url,'utf8');const ast=parse(source,{sourceType:'module',plugins:['jsx']}),returns=[];
  for(const statement of ast.program.body){const fn=statement.type==='ExportDefaultDeclaration'?statement.declaration:statement;if(fn.type==='FunctionDeclaration'&&['WorkspaceMenubar','ResolvedMenuItem','AppearanceMenu'].includes(fn.id.name))for(const item of fn.body.body)if(item.type==='ReturnStatement')returns.push(item.argument);}
  assert.equal(returns.length,3);for(const node of returns.sort((a,b)=>b.start-a.start))source=source.slice(0,node.start)+'adapt('+source.slice(node.start,node.end)+')'+source.slice(node.end);
  source=rebase(source,url).replace(JSON.stringify(chromeURL.href),JSON.stringify(chromeData));const result=await transform(source+`\nconst adapt=globalThis.${key}.adapt;`,{loader:'jsx',format:'esm'}),Menu=(await import('data:text/javascript;base64,'+Buffer.from(result.code).toString('base64'))).default;
  const owner={},canvas={width:20,height:20};let props={owner,request:null,open:true},menuProps={...bindWorkspaceMenuCommands(id=>calls.push(id)),resolveCommand:id=>({id,enabled:true}),readCommand:id=>({id,enabled:true}),nav:[],peers:[],theme:'dark',reducedMotion:false,activeStrand:'+'};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(SettingsDestinationProvider,{...props,panel:'workspace-menu'},React.createElement(Menu,menuProps))));};await render({});await run({nodes,focuses,calls,owner,render});
 }finally{if(root)await act(async()=>root.unmount());delete globalThis[key];if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;if(priorDocument===undefined)delete globalThis.document;else globalThis.document=priorDocument;}
}

for(const id of ['settings.appearance','settings.appearance.theme','settings.appearance.motion'])test('actual '+id+' reveals View then focuses the original control without activation',()=>fixture(async f=>{
 assert.equal(f.focuses.length,0);await f.render({request:{id,token:{},isCurrent:()=>true}});assert.equal(f.focuses.length,1);assert.equal(f.focuses[0].props['data-settings-control'],id.endsWith('.motion')?'settings.appearance.motion':'settings.appearance.theme');assert.deepEqual(f.calls,[]);await f.render({});assert.equal(f.focuses.length,1);assert.deepEqual(f.calls,[]);
}));

test('revoked admission, owner ABA and closed surface cannot claim focus or activate appearance',()=>fixture(async f=>{
 const request={id:'settings.appearance.motion',token:{},isCurrent:()=>false};await f.render({request});assert.equal(f.focuses.length,0);await f.render({owner:{}});await f.render({owner:f.owner});assert.equal(f.focuses.length,0);await f.render({request:{id:'settings.appearance.theme',token:{},isCurrent:()=>true},open:false});assert.equal(f.focuses.length,0);assert.deepEqual(f.calls,[]);
}));
