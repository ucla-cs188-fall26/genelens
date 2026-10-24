import test from 'node:test';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url);let serial=0;
const nodes=(tree,predicate)=>!tree||typeof tree!=='object'?[]:[...(predicate(tree)?[tree]:[]),...(tree.children||[]).flatMap(child=>nodes(child,predicate))];
const text=tree=>typeof tree==='string'||typeof tree==='number'?String(tree):!tree||typeof tree!=='object'?'':(tree.children||[]).map(text).join(' ');
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
async function mounted(run){
 const actorScope=createVerifiedToolActor("manual-af-fixture");
 const previous=Object.fromEntries(['window','localStorage','IS_REACT_ACT_ENVIRONMENT','__manualAF'].map(key=>[key,globalThis[key]]));
 const storage=new Map(),errors=[],lookups=[],submissions=[];
 const savedEvidence=[{id:'saved-evidence',record:{entryId:'saved-original'},origin:{revision:1}}],savedCorrespondences=[{id:'saved-correspondence',entryId:'saved-original'}];
 const work={id:'manual-intent-'+(++serial),state:{name:'Manual lookup',sequence:'ACGT'},structureEvidence:savedEvidence,structureCorrespondences:savedCorrespondences};
 const hsp={id:0,status:'parsed'},similarity=[{id:'stored-hit',status:'completed',sequence:'MKT',hits:[{accession:'P12345',alignments:[hsp]}]}];
 globalThis.window=new EventTarget();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const services={api:(path,body)=>{
  if(path.startsWith('/alphafold/database/')){const gate=deferred();lookups.push({path,...gate});return gate.promise;}
  if(path.endsWith('/similarity')){const gate=deferred();submissions.push({path,body,...gate});return gate.promise;}
  return Promise.resolve(path.endsWith('/structure-evidence')&&path.startsWith('/workspaces/'+work.id+'/')?savedEvidence:[]);
 },download(){},useWorkspaceJobs:()=>({jobs:[],similarity}),workspaceJobs:{ensure(){},refresh:async()=>{}}};
 globalThis.__manualAF=services;let root,props={work,readOnly:false,proteinContext:null,structureEnabled:false,onError:error=>errors.push(error)};
 try{
  const url=new URL('../src/AlphaFoldPanel.jsx',import.meta.url);let source=await readFile(url,'utf8');
  source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>{
   if(path.endsWith('.jsx'))return `const ${binding}=()=>null;`;
   if(path==='./api.js')return 'const {api,download}=globalThis.__manualAF;';
   if(path==='./use-workspace-jobs.js')return 'const {useWorkspaceJobs,workspaceJobs}=globalThis.__manualAF;';
   return `import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)};`;
  });
  source+='\nconst manualOwner=globalThis.__manualAF;function capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}export function Mounted(props){manualOwner.tree=AlphaFoldPanel(props);return null;}';
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'});
  const {Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#manual-intent-'+(++serial));
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Mounted,props)));};await render({});
  const remount=async()=>{
   await act(async()=>root.unmount());
   const nextCanvas={width:20,height:20};root=createRoot(nextCanvas);await root.configure({gl:{domElement:nextCanvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});
  };
  const all=predicate=>nodes(services.tree,predicate),find=predicate=>all(predicate)[0],button=name=>find(node=>node.type==='button'&&text(node).replace(/\s+/g,' ').trim()===name),input=()=>find(node=>node.type==='input'&&node.props.id==='af-accession');
  const change=async value=>act(async()=>input().props.onChange({target:{value}}));
  const click=async name=>{const node=button(name);assert.ok(node,name);assert.equal(Boolean(node.props.disabled),false,name+' must be enabled');let task;await act(async()=>{task=node.props.onClick();});return {task};};
  const settle=async(index,value,reject=false)=>act(async()=>{lookups[index][reject?'reject':'resolve'](value);});
  await run({render,remount,all,find,button,input,change,click,settle,lookups,submissions,errors,savedEvidence,savedCorrespondences,work,get tree(){return services.tree;}});
 }finally{
  try{for(const request of [...lookups,...submissions])request.resolve([]);if(root)await act(async()=>root.unmount());}finally{actorScope.retire();for(const [key,value]of Object.entries(previous)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
 }
}
function savedIntact(f){const view=f.find(node=>typeof node.type==='function'&&node.type.name==='SavedStructureEvidence');assert.ok(view);assert.deepEqual(view.props.evidence,f.savedEvidence);assert.deepEqual(view.props.correspondences,f.savedCorrespondences);}
for(const mode of ['success','error','ABA'])test(`manual accession ${mode} retires delayed original lookup but preserves recorded evidence`,()=>mounted(async f=>{
 await f.change('P12345');await f.click('Look up AlphaFold database');assert.equal(f.lookups.length,1);
 await f.change('Q99999');if(mode==='ABA')await f.change('P12345');
 await f.settle(0,mode==='error'?Error('Old A error'):[{entryId:'late-original-A',uniprotAccession:'P12345'}],mode==='error');
 assert.equal(f.all(node=>node.type==='h4'&&text(node)==='late-original-A').length,0,'Old input must not regain the active lookup result');assert.deepEqual(f.errors,[]);
 assert.equal(f.input().props.value,mode==='ABA'?'P12345':'Q99999');savedIntact(f);
 await f.change('Q99999');await f.click('Look up AlphaFold database');assert.equal(f.lookups.length,2);assert.match(f.lookups[1].path,/Q99999$/);
 await f.settle(1,[{entryId:'current-explicit-B',uniprotAccession:'Q99999'}]);assert.equal(f.all(node=>node.type==='h4'&&text(node)==='current-explicit-B').length,1);savedIntact(f);
 await f.render({proteinContext:{verifiedAccession:true,accession:'P00001',status:'ready'}});await f.render({proteinContext:null});assert.equal(f.input().props.value,'Q99999');assert.equal(f.lookups.length,2,'Manual field remains owned through external linked-context loss');
}));
test('retiring only manual lookup permits new lookup while stale original finally cannot unlock it',()=>mounted(async f=>{
 await f.change('P12345');await f.click('Look up AlphaFold database');await f.change('Q99999');
 await f.click('Look up AlphaFold database');assert.equal(f.lookups.length,2);
 assert.equal(f.button('Look up AlphaFold database').props.disabled,true);
 await f.settle(0,[{entryId:'old-A'}]);assert.equal(f.button('Look up AlphaFold database').props.disabled,true,'Old finally must not release current B busy ownership');
 await f.settle(1,[{entryId:'current-B'}]);assert.equal(f.button('Look up AlphaFold database').props.disabled,false);assert.equal(f.all(node=>node.type==='h4'&&text(node)==='current-B').length,1);
}));
for(const name of ['Look up P12345 in AlphaFold DB','Map explicit alignment 1 to P12345'])test(`manual editing retires hit-origin intent from ${name}`,()=>mounted(async f=>{
 await f.click('Similarity search');await f.click(name);assert.equal(f.lookups.length,1);await f.change('Q99999');
 assert.equal(f.all(node=>typeof node.type==='function'&&node.type.name==='StructureMapping').length,0);
 await f.settle(0,[{entryId:'late-hit-A'}]);assert.equal(f.all(node=>node.type==='h4'&&text(node)==='late-hit-A').length,0);savedIntact(f);
 await f.click('Existing structure');await f.click('Look up AlphaFold database');await f.settle(1,[{entryId:'manual-B'}]);
 const mapping=f.find(node=>typeof node.type==='function'&&node.type.name==='StructureMapping');assert.ok(mapping);assert.equal(mapping.props.alignment,null,'Manual B must not inherit stale explicit hit alignment');
}));
test('manual accession editing never releases unrelated similarity submission busy ownership',()=>mounted(async f=>{
 await act(async()=>f.find(node=>node.props.id==='af-protein').props.onChange({target:{value:'MKT'}}));
 await act(async()=>f.find(node=>node.props.id==='af-email').props.onChange({target:{value:'controlled@example.org'}}));
 const label=f.find(node=>node.type==='label'&&text(node).includes('Send this protein sequence and email'));
 const consent=nodes(label,node=>node.type==='input'&&node.props.type==='checkbox')[0];await act(async()=>consent.props.onChange({target:{checked:true}}));
 await f.click('Similarity search');await f.click('Similarity search');await f.click('Find similar proteins');assert.equal(f.submissions.length,1);await f.change('Q99999');
 assert.equal(f.button('Look up AlphaFold database').props.disabled,true);assert.equal(f.button('Find similar proteins').props.disabled,true);assert.equal(f.lookups.length,0);
 await act(async()=>f.submissions[0].resolve({id:'recorded-search'}));assert.equal(f.button('Look up AlphaFold database').props.disabled,false);assert.deepEqual(f.errors,[]);savedIntact(f);
}));
test('workspace ABA settles only the captured owner busy lease while a newer owner action remains held',()=>mounted(async f=>{
 await f.change('P12345');await f.click('Look up AlphaFold database');
 const other={...f.work,id:f.work.id+'-other',structureEvidence:[],structureCorrespondences:[]};
 await f.render({work:other});await f.change('Q99999');await f.click('Look up AlphaFold database');assert.equal(f.lookups.length,2);
 await f.settle(0,[{entryId:'retired-A'}]);assert.equal(f.button('Look up AlphaFold database').props.disabled,true,'Original A completion cannot release B lease');
 await f.render({work:f.work});assert.equal(f.button('Look up AlphaFold database').props.disabled,false,'Original captured A lease was cleaned despite switched visible owner');
 await f.change('P00001');await f.click('Look up AlphaFold database');assert.equal(f.lookups.length,3);
 await f.settle(1,[{entryId:'retired-B'}]);assert.equal(f.button('Look up AlphaFold database').props.disabled,true,'Retired B finally cannot release new A lease');
 await f.settle(2,[{entryId:'current-A'}]);assert.equal(f.button('Look up AlphaFold database').props.disabled,false);assert.equal(f.all(node=>node.type==='h4'&&text(node)==='current-A').length,1);assert.deepEqual(f.errors,[]);savedIntact(f);
}));
test('same-owner remount retires pending lookup lease without letting its old finally release new manual lookup',()=>mounted(async f=>{
 await f.change('P12345');await f.click('Look up AlphaFold database');assert.equal(f.lookups.length,1);
 await f.remount();await f.change('Q99999');assert.equal(f.input().props.value,'Q99999');
 await f.click('Look up AlphaFold database');assert.equal(f.lookups.length,2,'Remounted current user can issue the deliberate replacement lookup');
 await f.settle(0,[{entryId:'old-unmounted-A'}]);assert.equal(f.button('Look up AlphaFold database').props.disabled,true,'Old unmounted finally cannot release current B');assert.equal(f.all(node=>node.type==='h4'&&text(node)==='old-unmounted-A').length,0);
 await f.settle(1,[{entryId:'remounted-B'}]);assert.equal(f.button('Look up AlphaFold database').props.disabled,false);assert.equal(f.all(node=>node.type==='h4'&&text(node)==='remounted-B').length,1);savedIntact(f);
}));
test('same-owner remount retains unrelated similarity busy until its original task settles',()=>mounted(async f=>{
 await act(async()=>f.find(node=>node.props.id==='af-protein').props.onChange({target:{value:'MKT'}}));
 await act(async()=>f.find(node=>node.props.id==='af-email').props.onChange({target:{value:'controlled@example.org'}}));
 const label=f.find(node=>node.type==='label'&&text(node).includes('Send this protein sequence and email'));
 await act(async()=>nodes(label,node=>node.type==='input'&&node.props.type==='checkbox')[0].props.onChange({target:{checked:true}}));
 await f.click('Similarity search');await f.click('Find similar proteins');assert.equal(f.submissions.length,1);
 await f.remount();await f.change('Q99999');assert.equal(f.button('Look up AlphaFold database').props.disabled,true);assert.equal(f.lookups.length,0);
 await act(async()=>f.submissions[0].resolve({id:'recorded-original-search'}));assert.equal(f.button('Look up AlphaFold database').props.disabled,false);assert.deepEqual(f.errors,[]);savedIntact(f);
}));
