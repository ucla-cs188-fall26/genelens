import test from 'node:test';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';

const require=createRequire(import.meta.url);let serial=0;
const row=id=>({id,label:id,description:'Synthetic catalog metadata',type:'bed',compatibility:{state:'available',renderer:'interval'}});
async function fixture(run){
 const actorScope=createVerifiedToolActor("catalog-fixture");
 const prior={act:globalThis.IS_REACT_ACT_ENVIRONMENT,api:globalThis.__catalogProofAPI,host:globalThis.__catalogProofNative,storage:globalThis.localStorage};
 const host=createMountedNativeHost(),requests=[],writes=[],storage=new Map();let root;
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.__catalogProofNative=host.create;globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key)};
  globalThis.__catalogProofAPI=(path,options)=>{
   assert.ok(!options?.method||options.method==='GET','Catalog proof permits GET only');
   let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});requests.push({path,resolve,reject});return promise;
  };
  const compile=async(name,replacements={})=>{
   const url=new URL('../src/'+name,import.meta.url);let source=await readFile(url,'utf8');
   source=source.replace(/^import (.+?) from (['"])([^'"]+)\2;/gm,(original,binding,quote,path)=>{
    if(path==='./api.js')return 'const api=globalThis.__catalogProofAPI;';
    const target=replacements[path]??(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href);return `import ${binding} from ${JSON.stringify(target)};`;
   });
   source+='\nconst native=globalThis.__catalogProofNative;';
   return 'data:text/javascript;base64,'+Buffer.from((await transform(source,{loader:'jsx',format:'esm',jsxFactory:'native',jsxFragment:'React.Fragment'})).code).toString('base64')+'#catalog-'+(++serial);
  };
  const recovery=await compile('LegacyToolDraftRecovery.jsx');
  const status=await compile('ToolDraftStatus.jsx',{'./LegacyToolDraftRecovery.jsx':recovery}),Catalog=(await import(await compile('TrackCatalog.jsx',{'./ToolDraftStatus.jsx':status}))).default;
  let props={workspaceId:'catalog-owner-'+(++serial),genome:'hg38',enabledTracks:[],onAdd:async value=>writes.push(value)};
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Catalog,props)));};
  const nodes=()=>host.snapshot().children,find=predicate=>{const found=nodes().filter(predicate);assert.equal(found.length,1);return found[0];};
  const submit=()=>act(async()=>find(node=>node.type==='form').props.onSubmit({preventDefault(){}}));
  const hub=()=>find(node=>node.type==='input'&&node.props.type==='url');
  const text=()=>nodes().flatMap(node=>node.children).join('\n');
  await render({});assert.equal(requests.length,1);await run({requests,writes,render,submit,hub,text,find,props:()=>props,resolve:async(index,data)=>act(async()=>requests[index].resolve(data)),reject:async index=>act(async()=>requests[index].reject(Error('Controlled catalog transport failure')))});
  assert.deepEqual(writes,[],'Catalog load/inspection never adds evidence or submits scientific work');
 }finally{
  if(root)await act(async()=>root.unmount());actorScope.retire();for(const [key,value] of Object.entries({IS_REACT_ACT_ENVIRONMENT:prior.act,__catalogProofAPI:prior.api,__catalogProofNative:prior.host,localStorage:prior.storage})){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}
 }
}

test('same empty assembly catalog load retries an observed failure exactly once',async()=>fixture(async f=>{
 assert.match(f.requests[0].path,/\/genome\/hg38\/tracks\?$/);await f.reject(0);assert.match(f.text(),/Catalog failed/);
 await f.submit();assert.equal(f.requests.length,2,'Deliberate same-source Load must issue a new GET');assert.equal(f.requests[1].path,f.requests[0].path);assert.match(f.text(),/Catalog loading/);
 await f.resolve(1,[row('assembly-recovered')]);assert.match(f.text(),/Catalog ready/);assert.match(f.text(),/assembly-recovered/);assert.equal(f.requests.length,2);
}));
test('same selected hub URL load retries failure without changing source identity',async()=>fixture(async f=>{
 await f.resolve(0,[]);await act(async()=>f.hub().props.onChange({target:{value:'https://example.test/hub.txt'}}));await f.submit();assert.equal(f.requests.length,2);assert.match(f.requests[1].path,/hubUrl=https/);await f.reject(1);assert.match(f.text(),/Catalog failed/);
 await f.submit();assert.equal(f.requests.length,3);assert.equal(f.requests[2].path,f.requests[1].path);await f.resolve(2,[row('hub-recovered')]);assert.match(f.text(),/hub-recovered/);assert.match(f.text(),/Catalog ready/);
}));
test('retired source response cannot replace a newer catalog',async()=>fixture(async f=>{
 await act(async()=>f.hub().props.onChange({target:{value:'https://example.test/new-hub.txt'}}));await f.submit();assert.equal(f.requests.length,2);await f.resolve(1,[row('current-source')]);await f.resolve(0,[row('retired-source')]);assert.match(f.text(),/current-source/);assert.doesNotMatch(f.text(),/retired-source/);
}));
test('same assembly and source owner transition retires catalog and schema requests',async()=>fixture(async f=>{
 await f.resolve(0,[row('owner-a')]);await act(async()=>{f.find(node=>node.type==='button'&&node.children.join('')==='Inspect schema: owner-a').props.onClick();});assert.equal(f.requests.length,2);
 await f.render({workspaceId:f.props().workspaceId+'-next'});assert.equal(f.requests.length,3,'New owner must establish its own catalog request lifetime');assert.match(f.requests[2].path,/\/tracks\?/);assert.doesNotMatch(f.text(),/owner-a/);
 await f.resolve(2,[row('owner-b')]);await f.resolve(1,{fields:[{name:'stale-owner-schema'}]});assert.match(f.text(),/owner-b/);assert.doesNotMatch(f.text(),/stale-owner-schema|owner-a/);
}));
