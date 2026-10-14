import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {transform} from 'esbuild';

// Mount the production component/hooks; capture intrinsic JSX to inspect whether
// closed disclosures create JSON/pre nodes. Native toggle delivery stays in e2e.
const require=createRequire(import.meta.url),sourceURL=new URL('../src/MotifPredictionEvidence.jsx',import.meta.url);
let source=await readFile(sourceURL,'utf8');
source=source.replace(/from\s+(['"])([^'"]+)\1/g,(_,quote,specifier)=>`from ${quote}${specifier.startsWith('.')?new URL(specifier,sourceURL).href:pathToFileURL(require.resolve(specifier)).href}${quote}`);
source+=`\nfunction capture(type,props,...children){const node={type,props:props||{},children:children.flat(Infinity)};if(type==='details'){globalThis.__motifEvidenceTrees.push(node);return null;}return node;}`;
const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'});
const {default:Evidence}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
globalThis.IS_REACT_ACT_ENVIRONMENT=true;

test('closed motif evidence skips serialization, opens exact hit, and updates reused IDs without stale evidence',async()=>{
  const canvas={width:20,height:20},root=createRoot(canvas),trees=[];globalThis.__motifEvidenceTrees=trees;
  const serializations=[],originalStringify=JSON.stringify;
  function hit(version,score){return {id:'same-profile:0',name:'same-profile',profileVersion:version,start:0,end:2,strand:'+',score,source:{revision:version}};}
  const oldHit=hit('old',1),currentHit=hit('current',2),closedHit=hit('closed-next',3);
  JSON.stringify=function(value,...args){if([oldHit,currentHit,closedHit].includes(value))serializations.push(value.profileVersion);return originalStringify.call(this,value,...args);};
  const render=async value=>act(async()=>root.render(React.createElement(Evidence,{hit:value}))),tree=()=>trees.at(-1),pre=()=>tree().children.find(node=>node?.type==='pre'),toggle=async open=>{assert.notEqual(tree().props.open,open);await act(async()=>tree().props.onClick({target:{closest:()=>({parentElement:'summary-parent'})},currentTarget:'summary-parent',preventDefault(){}}));assert.equal(tree().props.open,open);};
  try{
    await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
    await render(oldHit);assert.deepEqual(serializations,[]);assert.equal(pre(),undefined);
    await render(currentHit);assert.deepEqual(serializations,[]);assert.equal(pre(),undefined);
    await toggle(true);assert.deepEqual(serializations,['current']);assert.equal(JSON.parse(pre().children[0]).score,2);assert.equal(JSON.parse(pre().children[0]).source.revision,'current');
    const renders=trees.length;await render(currentHit);assert.equal(trees.length,renders);assert.deepEqual(serializations,['current']);
    await render(oldHit);assert.deepEqual(serializations,['current','old']);assert.equal(JSON.parse(pre().children[0]).profileVersion,'old');
    await toggle(false);assert.equal(pre(),undefined);await render(closedHit);assert.equal(pre(),undefined);assert.deepEqual(serializations,['current','old']);
    await toggle(true);assert.deepEqual(serializations,['current','old','closed-next']);assert.equal(JSON.parse(pre().children[0]).source.revision,'closed-next');
  }finally{await act(async()=>root.unmount());JSON.stringify=originalStringify;delete globalThis.__motifEvidenceTrees;}
});
