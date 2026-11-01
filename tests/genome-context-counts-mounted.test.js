import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');
const source=await readFile(new URL('../src/GenomeContext.jsx',import.meta.url),'utf8'),bytes=Buffer.from(source.replace(/\r\n/g,'\n'));
// Reviewed generated-motif import/icon styling; reversing only those two edits
// restores original blob 7d49d292a8374120b2138b3ca59712fe4ea7665f exactly.
// Root reviewed only truthful compact omission counts/fallback invitation;
// original source filtering, statuses, limits and full-track action unchanged.
assert.equal(createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'),'6d2ae45a909790d5e41b77634079ed60dc801243');
// Reviewed additive finite-palette/outline meaning only; source filtering, counts,
// full-track controls and scientific source values unchanged.
// Keep the exact palette declaration, avoiding an unrelated complete 2D tree
// import. Icons are native symbolic hosts; embedded mode excludes window resize.
const paletteSource=await readFile(new URL('../src/SequenceTracks.jsx',import.meta.url),'utf8');
const palette=parse(paletteSource,{sourceType:'module',plugins:['jsx']}).program.body.flatMap(node=>node.declaration?.declarations||[]).filter(node=>node.id.name==='TRACK_COLORS');assert.equal(palette.length,1);
const paletteDeclaration='const '+paletteSource.slice(palette[0].start,palette[0].end)+';';
let serial=0;
async function mounted(data,run){
 const host=createMountedNativeHost(),key='__contextCounts'+(++serial),prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis[key]=host.create;
 const declarations=parse(source,{sourceType:'module',plugins:['jsx']}).program.body.filter(node=>node.type==='ImportDeclaration');let adapted=source;
 for(const node of declarations.sort((a,b)=>b.start-a.start)){
  let replacement;
  if(node.source.value==='./SequenceTracks.jsx')replacement=paletteDeclaration;
  else if(node.source.value==='lucide-react')replacement='const Layers=()=>native("span",null,"Layers"),ChevronDown=()=>native("span",null,"Expand");';
  else if(node.source.value==='./PersistedWindowResize.jsx')replacement='const WindowResize=()=>{throw Error("Nonembedded resize outside fixture scope");};';
  else{const href=node.source.value.startsWith('.')?new URL(node.source.value,new URL('../src/GenomeContext.jsx',import.meta.url)).href:pathToFileURL(require.resolve(node.source.value)).href;replacement=source.slice(node.start,node.end).replace(source.slice(node.source.start,node.source.end),JSON.stringify(href));}
  adapted=adapted.slice(0,node.start)+replacement+adapted.slice(node.end);
 }
 const compiled=await transform(`const native=globalThis[${JSON.stringify(key)}];`+adapted,{loader:'jsx',format:'esm',jsxFactory:'native'}),View=(await import('data:text/javascript;base64,'+Buffer.from(compiled.code).toString('base64'))).default;
 const state={genome:'custom',chrom:'SIMULATED',start:0,sequence:'ACGT'.repeat(25),source:'SIMULATED',overlays:{hidden:false}},view={center:50,span:100},before=structuredClone({data,state,view}),calls=[];
 const canvas={width:20,height:20},root=createRoot(canvas);
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(View,{state,view,data,level:'sequence',embedded:true,onTracks:()=>calls.push('tracks')})));
  const inventory=()=>host.snapshot().children,text=()=>inventory().map(node=>node.children.join('')).join('\n');
  await run({inventory,text,calls,open:async()=>{const button=inventory().find(node=>node.type==='button'&&node.children.join('')==='Open genome tracks');assert.ok(button);await act(async()=>button.props.onClick());}});
  assert.deepEqual({data,state,view},before,'Compact presentation must not mutate source, visibility or query');
 }finally{await act(async()=>root.unmount());delete globalThis[key];if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
test('compact current-query gene names and enabled tracks disclose shown/total/omitted without claiming census',async()=>{
 const genes=Array.from({length:7},(_,i)=>({id:'g'+i,name:'Gene'+i,start:10+i,end:20+i}));genes.push({...genes[0],id:'duplicate-name'},{id:'outside',name:'OUTSIDE',start:150,end:160});
 const data={tracks:[{id:'genes',kind:'genes',label:'Current gene evidence',status:'ready',features:genes},...Array.from({length:5},(_,i)=>({id:'e'+i,kind:'custom',label:'Evidence '+i,status:'ready',features:[]})),{id:'seventh',kind:'custom',label:'Seventh failed evidence',status:'failed',features:[]},{id:'hidden',kind:'custom',label:'HIDDEN',features:[]}]};
 await mounted(data,async f=>{assert.equal(f.inventory().filter(node=>node.props.className==='context-track-row').length,6);assert.ok(f.text().includes('Gene0'));assert.ok(!f.text().includes('OUTSIDE'));assert.ok(!f.text().includes('HIDDEN'));await f.open();assert.deepEqual(f.calls,['tracks']);
  assert.match(f.text(),/5 of 7 distinct[^\n]*names[^\n]*2[^\n]*not shown/i,'Names must describe distinct names in loaded current-query evidence, not all biological genes');
  assert.match(f.text(),/6 of 7 enabled[^\n]*tracks[^\n]*1[^\n]*not shown/i,'Seventh enabled track must not be silently omitted');
  assert.match(f.text(),/Open genome tracks[^\n]*all enabled|all enabled[^\n]*Open genome tracks/i,'Full inventory fallback scope must be explicit');
 });
});
test('below-limit failed and pending rows retain truthful status and original full fallback',()=>mounted({tracks:[{id:'pending',kind:'custom',label:'Pending source',status:'pending',features:[]},{id:'failed',kind:'custom',label:'Failed source',status:'failed',features:[]}]},async f=>{
 const rows=f.inventory().filter(node=>node.props.className==='context-track-row');assert.equal(rows.length,2);assert.match(f.text(),/pending/);assert.match(f.text(),/failed/);assert.match(f.text(),/Unavailable/);assert.match(f.text(),/Coverage unresolved/);assert.doesNotMatch(f.text(),/not shown/);await f.open();assert.deepEqual(f.calls,['tracks']);
}));
test('empty loaded track inventory remains unavailable rather than negative biological evidence',()=>mounted({tracks:[]},async f=>{
 assert.match(f.text(),/No evidence tracks attached to this project sequence/);assert.match(f.text(),/No named genes in loaded tracks/);assert.doesNotMatch(f.text(),/not shown|zero genes|no gene activity/i);await f.open();assert.deepEqual(f.calls,['tracks']);
}));
