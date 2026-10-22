import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
import {activateWorkspaceFieldActor,workspaceFieldStore} from '../src/workspace-field-owner.js';

const require=createRequire(import.meta.url);
test('actual tool status offers deliberate local export without displaying or adopting private legacy values',async()=>{
  const prior={storage:globalThis.localStorage,act:globalThis.IS_REACT_ACT_ENVIRONMENT,fixture:globalThis.__legacyExportProof};
  const key='biolens:tool-draft:v1:'+JSON.stringify(['legacy-native','alphafold','email']);
  const raw='{"version":1,"value":"PRIVATE_prior@example.test","unknown":"keep exact"}\n';
  const values=new Map([[key,raw]]),downloads=[],host=createMountedNativeHost();let root;
  globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  globalThis.__legacyExportProof={host,download:(...args)=>downloads.push(args)};
  activateWorkspaceFieldActor('legacy-export-actor');
  workspaceFieldStore.acquire('legacy-native','alphafold','email','');
  const compiled=new Map();
  async function compile(url){
    if(compiled.has(url.href))return compiled.get(url.href);
    let source=await readFile(url,'utf8');
    for(const match of [...source.matchAll(/^import\s+(.+?)\s+from\s+(['"])([^'"]+)\2\s*;/gm)]){
      const [whole,binding,,path]=match;
      if(path==='./api.js'){source=source.replace(whole,'const {download}=globalThis.__legacyExportProof;');continue;}
      const target=path.startsWith('.')?new URL(path,url):null;
      const href=target?(target.pathname.endsWith('.jsx')?await compile(target):target.href):pathToFileURL(require.resolve(path)).href;
      source=source.replace(whole,`import ${binding} from ${JSON.stringify(href)};`);
    }
    source+='\nconst native=globalThis.__legacyExportProof.host.create;';
    const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'native',jsxFragment:'React.Fragment'});
    const result='data:text/javascript;base64,'+Buffer.from(code).toString('base64');compiled.set(url.href,result);return result;
  }
  const nodes=()=>host.snapshot().children;
  const text=()=>nodes().flatMap(node=>node.children).join(' ');
  const button=name=>nodes().find(node=>node.type==='button'&&node.children.join('')===name);
  try{
    const Status=(await import(await compile(new URL('../src/ToolDraftStatus.jsx',import.meta.url)))).default;
    root=createRoot({width:20,height:20});
    await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
    await act(async()=>root.render(React.createElement(Status,{workspaceId:'legacy-native'})));
    assert.doesNotMatch(text(),/PRIVATE_prior/);assert.deepEqual(downloads,[]);
    const review=button('Review unassigned local drafts');assert.ok(review);
    assert.equal(review.props.type,'button','recovery must not submit an ancestor scientific form');
    await act(async()=>review.props.onClick());
    assert.match(text(),/ownership is unknown/i);assert.match(text(),/alphafold/);assert.match(text(),/email/);
    assert.doesNotMatch(text(),/PRIVATE_prior/);assert.deepEqual(downloads,[]);
    const exportButton=button('Export original unassigned draft 1');assert.ok(exportButton);
    assert.equal(exportButton.props.type,'button');
    const retired=exportButton.props.onClick;
    await act(async()=>exportButton.props.onClick());
    assert.equal(downloads.length,1);
    const exported=JSON.parse(downloads[0][1]);assert.equal(exported.unowned,true);assert.equal(exported.originalText,raw);
    assert.equal(values.get(key),raw);assert.equal(workspaceFieldStore.value(workspaceFieldStore.acquire('legacy-native','alphafold','email','')),'');
    values.set(key,'changed while this review remains open');
    await act(async()=>exportButton.props.onClick());
    assert.equal(downloads.length,1,'current mounted callback cannot export a changed original');
    assert.match(text(),/Review again/);
    await act(async()=>activateWorkspaceFieldActor('different-export-actor'));
    await act(async()=>retired());assert.equal(downloads.length,1,'retired account callback exports nothing');
    await act(async()=>root.unmount());root=null;
    retired();assert.equal(downloads.length,1,'unmounted disclosure cannot export');
  }finally{
    if(root)await act(async()=>root.unmount());
    activateWorkspaceFieldActor(null);
    for(const [name,value]of Object.entries({localStorage:prior.storage,IS_REACT_ACT_ENVIRONMENT:prior.act,__legacyExportProof:prior.fixture})){
      if(value===undefined)delete globalThis[name];else globalThis[name]=value;
    }
  }
});
