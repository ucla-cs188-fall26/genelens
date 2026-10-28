import {automaticCoordinateFixtureImports} from './helpers/automatic-coordinate-fixture-imports.js';
import test from 'node:test';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import assert from 'node:assert/strict';
import React,{act,useMemo} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {transform} from 'esbuild';
import {guideCandidates} from '../shared/local-guides.js';
import {AutomaticPresentationContext,useResultPresentation} from '../src/automatic-result-presentation-context.js';
import {useWorkspaceField} from '../src/use-workspace-field.js';
import {automaticPresentationValue,updateAutomaticPresentation} from '../shared/automatic-result-presentation.js';

// Mount the actual guide disclosure expression and actual ResultList body.
// This isolates presentation, not the full AutomaticAnalysis controller/App.
const source=(await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8')).replace(/\r\n/g,'\n');
const begin=source.indexOf('{result.guides&&<details'),end=source.indexOf('\n      {result.primers&&',begin);
assert.ok(begin>0&&end>begin,'actual guide result disclosure boundaries');
const expression=source.slice(begin+1,end).trim().slice(0,-1);
const list=source.slice(source.indexOf('function ResultList('));
const bindings={React,useResultPresentation};
const previousBindings=globalThis.__guideCoverageBindings;
let Mounted;
try{
 globalThis.__guideCoverageBindings=bindings;
 const {code}=await transform(automaticCoordinateFixtureImports+`const {React,useResultPresentation}=globalThis.__guideCoverageBindings;
 const Fragment=Symbol.for('react.fragment');
 function capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}
 ${list}
 function Rows(props){globalThis.__guideCoverageRows=ResultList(props);return null;}
 export function Mounted({guides,onSelect}){const result={guides},disclosure=()=>({});const select=(item,_kind,options)=>onSelect(item,options);
 globalThis.__guideCoverageTree=(${expression});
 return React.createElement(Rows,{slot:'guides',items:guides.candidates,onSelect});}`,{loader:'jsx',format:'esm',jsxFactory:'capture',jsxFragment:'Fragment'});
 ({Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')));
}finally{if(previousBindings===undefined)delete globalThis.__guideCoverageBindings;else globalThis.__guideCoverageBindings=previousBindings;}
const text=node=>Array.isArray(node)?node.map(text).join(''):node&&typeof node==='object'?text(node.children):node==null?'':String(node);
const all=node=>Array.isArray(node)?node.flatMap(all):node&&typeof node==='object'?[node,...all(node.children)]:[];
function Harness(props){
 const [record,setRecord]=useWorkspaceField('guide-coverage-proof','automatic-result-presentation:studio','input',{});
 const presentation=useMemo(()=>({
  value:(key,fallback)=>automaticPresentationValue(record,key,fallback),
  set:(key,next,fallback)=>setRecord(previous=>updateAutomaticPresentation(previous,key,next,fallback)),
  detail:(key,initial=false)=>({open:automaticPresentationValue(record,'detail:'+key,initial),onClick:event=>{if(event.target.closest('summary')?.parentElement!==event.currentTarget)return;event.preventDefault();setRecord(previous=>updateAutomaticPresentation(previous,'detail:'+key,value=>!value,initial));}}),
 }),[record,setRecord]);
 return React.createElement(AutomaticPresentationContext.Provider,{value:presentation},React.createElement(Mounted,props));
}

const cases=[
 {name:'ambiguous windows are unevaluated, not a negative search',sequence:'N'.repeat(100),options:{},check:result=>{assert.equal(result.total,0);assert.equal(result.coverage.evaluated,0);assert.ok(result.coverage.skipped>0);},expected:/No guide\/PAM windows evaluated/i},
 {name:'concrete no-hit windows report actual evaluation scope',sequence:'A'.repeat(100),options:{},check:result=>{assert.equal(result.total,0);assert.ok(result.coverage.evaluated>0);assert.equal(result.coverage.skipped,0);},expected:/No matching guide geometry in evaluated windows/i},
 {name:'capped candidates retain total and evaluation coverage',sequence:'G'.repeat(100),options:{cap:1},check:result=>{assert.ok(result.total>1);assert.equal(result.candidates.length,1);assert.equal(result.capped,true);},expected:/1 retained.*(?:total|matching)/i},
 {name:'retained candidates are distinct from the visible paginated rows',sequence:'G'.repeat(100),options:{},pagination:true,check:result=>{assert.ok(result.candidates.length>20);assert.equal(result.capped,false);},expected:/retained.*total matching geometry/i},
 {name:'short input has no eligible windows rather than ambiguous exclusions',sequence:'ACGT',options:{},check:result=>{assert.equal(result.coverage.windows,0);assert.equal(result.coverage.skipped,0);},expected:/No eligible guide\/PAM windows/i},
 {name:'legacy missing coverage and total remain unknown',legacy:true,check:result=>{assert.equal(result.coverage,undefined);assert.equal(result.total,undefined);},expected:/coverage (?:unavailable|unknown|not recorded)/i},
];
for(const entry of cases)test('actual guide result presentation: '+entry.name,async()=>{
 const actorScope=createVerifiedToolActor("guide-fixture");
 const prior={act:globalThis.IS_REACT_ACT_ENVIRONMENT,tree:globalThis.__guideCoverageTree,rows:globalThis.__guideCoverageRows};
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const guides=entry.legacy?{status:'ready',candidates:[],specificity:'Genome-wide uniqueness unknown; no efficiency prediction or optimization performed.'}:guideCandidates(entry.sequence,entry.options),snapshot=structuredClone(guides);entry.check(guides);
 const canvas={width:20,height:20},root=createRoot(canvas),picks=[];
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(Harness,{guides,onSelect:(...args)=>picks.push(args)})));
  const rendered=text(globalThis.__guideCoverageTree).replace(/\s+/g,' ').trim();
  assert.ok(rendered.includes(guides.specificity),'existing non-specificity warning remains');
  if(guides.coverage){
   assert.ok(rendered.includes(`${guides.coverage.evaluated}/${guides.coverage.windows} windows evaluated`),'actual evaluated/window counts must be visible');
   assert.ok(rendered.includes(`${guides.coverage.skipped} skipped`),'ambiguity exclusions must be visible');
   assert.ok(rendered.includes(guides.scope),'supplied sequence/target scope must be visible');
  }else assert.match(rendered,/total (?:unavailable|unknown|not recorded)/i,'missing total must not become a zero count');
  assert.match(rendered,entry.expected);
  if(entry.pagination){
   assert.ok(rendered.includes(`${guides.candidates.length} retained`));
   const rows=all(globalThis.__guideCoverageRows),items=rows.filter(node=>node.type==='li');
   assert.equal(items.length,20,'existing first-page rendering budget remains20');
   const more=rows.find(node=>node.type==='button'&&text(node).startsWith('Show 50 more'));
   assert.ok(more,'remaining candidates are explicitly reachable');
   assert.ok(text(more).includes(`${guides.candidates.length-20} remaining`));
   await act(async()=>more.props.onClick());
   assert.equal(all(globalThis.__guideCoverageRows).filter(node=>node.type==='li').length,Math.min(70,guides.candidates.length),'existing page action reveals actual retained candidates');
  }
  const button=all(globalThis.__guideCoverageRows).find(node=>node.type==='button');
  if(guides.candidates.length){assert.ok(button);button.props.onClick({ctrlKey:false});button.props.onClick({ctrlKey:true});assert.equal(picks[0][0],guides.candidates[0]);assert.deepEqual(picks[0][1],{zoom:false});assert.deepEqual(picks[1][1],{zoom:true});}
  else assert.equal(button,undefined);
  assert.deepEqual(guides,snapshot,'display never changes guide science or input scope');
 }finally{await act(async()=>root.unmount());actorScope.retire();for(const[key,value]of Object.entries({IS_REACT_ACT_ENVIRONMENT:prior.act,__guideCoverageTree:prior.tree,__guideCoverageRows:prior.rows})){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
});
