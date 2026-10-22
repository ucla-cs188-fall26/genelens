import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {transform} from 'esbuild';

const require=createRequire(import.meta.url);
const sourceURL=new URL('../src/JasparCollection.jsx',import.meta.url);
let source=await readFile(sourceURL,'utf8');
const analysis=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8');
const callback=analysis.match(/const changeProfiles=useCallback\([^\n]+/g);
assert.equal(callback?.length,1);
const importRef=analysis.match(/const profileImportRef=useRef\(null\);/g);
assert.equal(importRef?.length,1);
assert.match(analysis,/<JasparCollection value=\{settings.profileIds\} onChange=\{changeProfiles\}/);
// Real React memo/hooks and the exact production functional callback; library
// transport is controlled. Intrinsic JSX is captured, not rendered into a DOM.
const libraryImport="import {JASPAR_LIBRARY,loadJasparVertebrates,verifiedJasparCatalog} from '../shared/jaspar-library.js';";
assert.ok(source.includes(libraryImport));
source=source.replace(libraryImport,
  'import {verifiedJasparCatalog} from "../shared/jaspar-library.js";const JASPAR_LIBRARY={count:1019,source:"https://example.invalid/fixture"};const loadJasparVertebrates=()=>globalThis.__jasparFixture.promise;');
assert.ok(!source.includes(libraryImport),'only the exact original loader import is replaced');
// Only the original deferred transport/count fixture is controlled. The new
// verification predicate and actual context/profile helpers remain real; this
// synthetic catalog cannot impersonate a verified exact-row destination.
source=source.replace(/from\s+(['"])([^'"]+)\1/g,(_,quote,specifier)=>`from ${quote}${specifier.startsWith('.')?new URL(specifier,sourceURL).href:pathToFileURL(require.resolve(specifier)).href}${quote}`);
source+=`
export function Parent(props){
 const [settings,setSettings]=React.useState({profileIds:['MA0000.1'],other:'initial'});
 const useCallback=React.useCallback,useRef=React.useRef;
 ${importRef[0]}
 profileImportRef.current={invalidate:()=>globalThis.__jasparFixture.invalidations++};
 ${callback[0]}
 globalThis.__jasparFixture.settings=settings;globalThis.__jasparFixture.setSettings=setSettings;
 return React.createElement(JasparMemo,{value:settings.profileIds,onChange:changeProfiles,sequenceLength:props.sequenceLength});
}
const JasparMemo=React.memo(JasparCollection);
function capture(type,props,...children){
 const node={type,props:props||{},children:children.flat(Infinity)};
 if(type==='details'){globalThis.__jasparFixture.trees.push(node);return null;}
 return node;
}`;
// Use the production exported memo wrapper, not a test-only second wrapper.
source=source.replace('export default React.memo(JasparCollection);','const ProductionMemo=React.memo(JasparCollection);export default ProductionMemo;').replace('const JasparMemo=React.memo(JasparCollection);','const JasparMemo=ProductionMemo;');
const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'});
const {Parent}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
globalThis.IS_REACT_ACT_ENVIRONMENT=true;

test('mounted catalog skips unrelated parent updates but honors library, query, page, profiles and length',async()=>{
 let resolveLibrary;
 const fixture={trees:[],invalidations:0,promise:new Promise(resolve=>{resolveLibrary=resolve;})};
 globalThis.__jasparFixture=fixture;
 const canvas={width:100,height:100},root=createRoot(canvas);
 let props={sequenceLength:100000,owner:'one',tick:0};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Parent,props)));};
 const tree=()=>fixture.trees.at(-1);
 const all=(node=tree())=>[node,...(node?.children||[]).filter(child=>child&&typeof child==='object').flatMap(child=>all(child))];
 const text=node=>node&&typeof node==='object'?(node.children||[]).map(text).join(''):String(node??'');
 const button=label=>all().find(node=>node.type==='button'&&text(node)===label);
 let filterCalls=0;
 const motifs=Array.from({length:1019},(_,i)=>({id:`MA${String(i).padStart(4,'0')}.1`,name:`Factor${i}`,width:10,supported:true}));
 Object.defineProperty(motifs,'filter',{value:function(...args){filterCalls++;return Array.prototype.filter.apply(this,args);}});
 try {
   await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:100,height:100,top:0,left:0},frameloop:'never',dpr:1});
   await render({});assert.match(text(tree()),/Loading and verifying/);
   await act(async()=>resolveLibrary({motifs,sha256:'fixture',retrievedAt:'fixture'}));
   assert.equal(all().filter(node=>node.type==='li').length,40);
   assert.match(text(tree()),/99,991 selected model windows/);
   const count=fixture.trees.length,reads=filterCalls;
   for(let i=0;i<20;i++)await render({tick:i,owner:i%2?'two':'one'});
   assert.equal(fixture.trees.length,count);assert.equal(filterCalls,reads,'no repeat full-library filtering');
   assert.equal(fixture.invalidations,0,'unrelated renders are not explicit profile choices');
   await render({sequenceLength:200});assert.equal(fixture.trees.length,count+1);assert.match(text(tree()),/191 selected model windows/);
   await act(async()=>button('Next profiles').props.onClick());
   assert.equal(all().filter(node=>node.type==='li').length,40);assert.match(text(all().find(node=>node.type==='li')),/MA0040.1/);
   await act(async()=>button('Previous profiles').props.onClick());assert.match(text(all().find(node=>node.type==='li')),/MA0000.1/);
   const query=all().find(node=>node.type==='input'&&node.props.type!=='checkbox');
   await act(async()=>query.props.onChange({target:{value:'MA0084.1'}}));
   assert.equal(all().filter(node=>node.type==='li').length,1);assert.match(text(tree()),/MA0084.1/);
   // The production stable callback must merge the latest settings, not those
   // at first mount (nor anything captured from a prior owner render).
   await act(async()=>fixture.setSettings(previous=>({...previous,other:'new'})));
   const beforeToggle=fixture.trees.length;
   const checkbox=all().find(node=>node.type==='input'&&node.props.type==='checkbox');
   await act(async()=>checkbox.props.onChange());
   assert.equal(fixture.settings.other,'new');assert.deepEqual(fixture.settings.profileIds,['MA0000.1','MA0084.1']);
   assert.equal(fixture.invalidations,1,'the production callback invalidates a pending file before changing profiles');
   assert.equal(fixture.trees.length,beforeToggle+1);assert.match(text(tree()),/382 selected model windows/);
   await act(async()=>fixture.setSettings(previous=>({...previous,profileIds:['MA0084.1']})));
   assert.match(text(tree()),/191 selected model windows/);
   await act(async()=>button('Clear profile selection').props.onClick());assert.deepEqual(fixture.settings.profileIds,[]);
   await act(async()=>button('Restore core preset').props.onClick());assert.equal(fixture.settings.profileIds.length,5);
   assert.equal(fixture.invalidations,3);
 } finally {await act(async()=>root.unmount());delete globalThis.__jasparFixture;}
});
