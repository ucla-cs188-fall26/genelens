// Reviewed zero-width BED-only bounds/export delta; original FASTA parser and inventory assertions retained.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {parseImportInWorker} from '../src/parse-import-worker.js';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
const require=createRequire(import.meta.url);let serial=0;
for(const [name,pin]of [['../src/ImportPreview.jsx','7aa09839a6ff602f0d6689140b4ba091d89eb64e'],['../shared/import-format.js','8b8782049fc8b0a80e70cd98608c38ba0d9085fb']]){const bytes=Buffer.from((await readFile(new URL(name,import.meta.url),'utf8')).replace(/\r\n/g,'\n'));assert.equal(createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'),pin,'Review actual staged component/parser before updating pin');}
const original=Array.from({length:51},(_,index)=>`>SIMULATED-same-prefix-${String(index+1).padStart(3,'0')} original-description-${index+1}\n${'ACGT'.repeat(index+1)}\n`).join('');
const text=node=>node.children.join('');
async function mounted(run){
 const key='__fastaStaging'+(++serial),host=createMountedNativeHost(),prior=globalThis.IS_REACT_ACT_ENVIRONMENT,parses=[],imports=[],errors=[],state={genome:'custom',chrom:'SIMULATED-working',start:0,sequence:'ACGT',reference:'ACGT'},before=structuredClone(state);let root,props={state,referenceState:state,chromosomes:[],workspaceId:key,revision:1,onImport:value=>imports.push(value),onError:value=>errors.push(value)};
 globalThis[key]={native:host.create,parse:async(...args)=>{const value=await parseImportInWorker(...args);parses.push({text:args[0],options:args[1],value});return value;}};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 try{
  const url=new URL('../src/ImportPreview.jsx',import.meta.url);let source=await readFile(url,'utf8');assert.ok(source.includes("import { parseImportInWorker } from './parse-import-worker.js';"));source=source.replace("import { parseImportInWorker } from './parse-import-worker.js';",`const parseImportInWorker=(...args)=>globalThis[${JSON.stringify(key)}].parse(...args);`);
  source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);source=`const native=globalThis[${JSON.stringify(key)}].native;`+source;
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'native'}),{ImportPreview}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')),canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(ImportPreview,props))));};await render({});
  const nodes=()=>host.snapshot().children,find=predicate=>nodes().find(predicate),button=name=>find(node=>node.type==='button'&&text(node)===name),stage=async raw=>{await act(async()=>find(node=>node.props['aria-label']==='Import content').props.onChange({target:{value:raw}}));await act(async()=>button('Preview import').props.onClick());};
  await stage(original);assert.equal(parses.at(-1).value.format,'fasta');assert.equal(parses.at(-1).value.sequences.length,51);assert.equal(parses.at(-1).text,original,'Actual worker adapter receives complete source');assert.deepEqual(parses.at(-1).value.sequences.at(-1),{id:'SIMULATED-same-prefix-051',description:'original-description-51',sequence:'ACGT'.repeat(51)});
  await run({nodes,find,button,stage,render,parses,imports,errors,unmount:async()=>{await act(async()=>root.unmount());root=null;},get props(){return props;}});assert.deepEqual(state,before,'Inspection cannot mutate existing working construct');assert.deepEqual(errors,[]);
 }finally{if(root)await act(async()=>root.unmount());delete globalThis[key];if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
test('actual multiFASTA staging exposes complete bounded named record roster before creating documents',()=>mounted(async f=>{
 const rows=()=>f.nodes().filter(node=>node.type==='li'&&text(node).startsWith('Record '));assert.equal(rows().length,50,'Bounded named-record preview is missing');
 for(let index=0;index<50;index++)assert.equal(text(rows()[index]),`Record ${index+1} · SIMULATED-same-prefix-${String(index+1).padStart(3,'0')} · ${(index+1)*4} bases · original-description-${index+1}`);
 assert.ok(f.nodes().some(node=>text(node)==='All 51 named FASTA records will create 51 separate custom workspaces.'));
 const next=f.button('Next FASTA records');assert.ok(next);assert.equal(f.button('Previous FASTA records').props.disabled,true);await act(async()=>next.props.onClick());assert.equal(rows().length,1);assert.equal(text(rows()[0]),'Record 51 · SIMULATED-same-prefix-051 · 204 bases · original-description-51');assert.equal(f.button('Next FASTA records').props.disabled,true);assert.equal(f.imports.length,0);
 await act(async()=>f.button('Previous FASTA records').props.onClick());assert.equal(rows().length,50);assert.equal(f.button('Previous FASTA records').props.disabled,true);
}));
test('actual all-record import retains every original identifier description and sequence without selection redesign',()=>mounted(async f=>{
 const parsed=f.parses.at(-1).value,copy=structuredClone(parsed);await act(async()=>f.button('Create 51 workspaces').props.onClick());assert.equal(f.imports.length,1);assert.equal(f.imports[0].text,original);assert.equal(f.imports[0].format,'fasta');assert.deepEqual(f.imports[0].preview,copy);assert.deepEqual(parsed,copy);assert.equal(f.imports[0].preview.sequences.length,51);assert.equal(f.imports[0].context.workspaceId,f.props.workspaceId);
}));
test('replacement staging retires original roster controls and resets original ordinal without importing',()=>mounted(async f=>{
 const next=f.button('Next FASTA records');assert.ok(next);const retired=next.props.onClick;await act(async()=>retired());
 await f.stage('>SIMULATED-replacement new-source-description\nACGTN\n');const rows=()=>f.nodes().filter(node=>node.type==='li'&&text(node).startsWith('Record '));assert.equal(rows().length,1);assert.equal(text(rows()[0]),'Record 1 · SIMULATED-replacement · 5 bases · new-source-description');await act(async()=>retired());assert.equal(rows().length,1);assert.equal(text(rows()[0]),'Record 1 · SIMULATED-replacement · 5 bases · new-source-description');assert.equal(f.imports.length,0);
 await f.render({pending:true});assert.equal(f.button('Create 1 workspace').props.disabled,true);assert.equal(f.button('Next FASTA records').props.disabled,true);assert.equal(f.button('Previous FASTA records').props.disabled,true);
}));
test('roster callbacks cannot cross workspace ABA pending or unmount boundaries',()=>mounted(async f=>{
 const rows=()=>f.nodes().filter(node=>node.type==='li'&&text(node).startsWith('Record ')),owner=f.props.workspaceId,retired=f.button('Next FASTA records').props.onClick;
 await f.render({workspaceId:owner+'-B',revision:2});await f.stage(original);assert.equal(rows().length,50);await act(async()=>retired());assert.equal(rows().length,50,'Old workspace cannot advance replacement roster');
 await f.render({workspaceId:owner,revision:1});await f.stage(original);await act(async()=>retired());assert.equal(rows().length,50,'ABA does not revive original callback');
 const beforePending=f.button('Next FASTA records').props.onClick;await f.render({pending:true});await act(async()=>beforePending());assert.equal(rows().length,50,'Pending import disables previously captured pagination');await f.render({pending:false});const beforeUnmount=f.button('Next FASTA records').props.onClick;await f.unmount();await act(async()=>beforeUnmount());assert.equal(f.nodes().length,0);assert.equal(f.imports.length,0);
}));
