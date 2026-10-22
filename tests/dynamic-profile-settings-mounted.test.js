import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useMemo,useImperativeHandle,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {loadJasparVertebrates} from '../shared/jaspar-library.js';
import {searchWorkspaceCommands} from '../shared/workspace-command-registry.js';
import {SettingsDestinationProvider} from '../src/settings-destination-context.js';
const require=createRequire(import.meta.url),library=await loadJasparVertebrates();
assert.equal(library.motifs.length,1019);assert.match(library.sha256,/^[0-9a-f]{64}$/);
const target=library.motifs[75],sameName=library.motifs.find((row,index)=>index>40&&library.motifs.some(other=>other!==row&&other.name===row.name));assert.ok(sameName);
const exactId=motif=>`settings.jaspar.profile:${library.sha256}:${motif.id}`;

async function mounted(run){
 const key='__dynamicProfileBaseline',priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT,nodes=new Set(),changes=[];let root;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const Host=React.forwardRef(function Host({tag,...props},ref){const node=useMemo(()=>({tag,isConnected:true,focus(){}}),[]);node.props=props;useImperativeHandle(ref,()=>node,[node]);useLayoutEffect(()=>{nodes.add(node);return()=>{nodes.delete(node);node.isConnected=false;};},[]);return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));});
 globalThis[key]=(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children);
 try{
  const rebase=(source,url)=>source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>`import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)};`);
  const settingsURL=new URL('../src/settings-destination-context.js',import.meta.url),settings=await transform(rebase(await readFile(settingsURL,'utf8'),settingsURL).replaceAll('React.createElement','native')+`\nconst native=globalThis.${key};`,{loader:'jsx',format:'esm'}),settingsData='data:text/javascript;base64,'+Buffer.from(settings.code).toString('base64');
  const url=new URL('../src/JasparCollection.jsx',import.meta.url);let source=rebase(await readFile(url,'utf8'),url).replace(JSON.stringify(settingsURL.href),JSON.stringify(settingsData));const {code}=await transform(source+`\nconst native=globalThis.${key};`,{loader:'jsx',format:'esm',jsxFactory:'native'}),Collection=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default;
  const controller={status:'ready',library,error:'',retry(){throw Error('Arrival must not retry');}},selected=[library.motifs[0].id],owner={};let request=null;
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async next=>{request=next;await act(async()=>root.render(React.createElement(SettingsDestinationProvider,{owner,panel:'automatic',open:true,request},React.createElement(Collection,{controller,value:selected,onChange:value=>changes.push(value),sequenceLength:200}))));};await render(null);
  await run({nodes,changes,selected,controller,render});
 }finally{if(root)await act(async()=>root.unmount());assert.deepEqual(changes,[],'readiness/navigation must not select a model');delete globalThis[key];if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;}
}
const text=value=>value==null?'':typeof value==='string'?value:Array.isArray(value)?value.map(text).join(''):text(value.props?.children);

test('verified immutable matrix IDs, including equal names, are individually searchable exact setting destinations',()=>{
 assert.notEqual(target.id,sameName.id);assert.ok(library.motifs.filter(row=>row.name===sameName.name).length>1);
 for(const motif of [target,sameName]){
  const results=searchWorkspaceCommands(motif.id,{profileSettingsCatalog:{library,isCurrent:()=>true}},{});
  assert.ok(results.some(row=>row.id===exactId(motif)),`exact verified matrix destination ${motif.id}`);
 }
});

test('actual >40-profile collection materializes exact request without replacing the user catalog query or selecting a profile',()=>mounted(async f=>{
 assert.equal([...f.nodes].filter(node=>node.tag==='input'&&node.props.type==='checkbox').length,40,'actual original row window remains bounded');
 const query=()=>[...f.nodes].find(node=>node.tag==='input'&&node.props['data-settings-control']==='settings.jaspar.query');assert.ok(query());
 await act(async()=>query().props.onChange({target:{value:'preserve my unmatched catalog draft'}}));assert.equal(query().props.value,'preserve my unmatched catalog draft');assert.deepEqual(f.changes,[]);
 await f.render({id:exactId(target),token:{},isCurrent:()=>true});
 assert.equal(query().props.value,'preserve my unmatched catalog draft');assert.deepEqual(f.selected,[library.motifs[0].id]);assert.equal(f.controller.library,library);
 const field=[...f.nodes].find(node=>node.props['data-settings-control']===exactId(target));assert.ok(field,'exact original matrix checkbox must be reachable outside the existing filter/page');assert.equal(field.tag,'input');assert.equal(field.props.type,'checkbox');assert.equal(field.props.checked,false);
}));
