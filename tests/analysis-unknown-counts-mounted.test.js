import {automaticCoordinateFixtureImports} from './helpers/automatic-coordinate-fixture-imports.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useMemo} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {transform} from 'esbuild';
import {enumerateOrfs} from '../shared/local-orfs.js';
import {primerCandidates} from '../shared/automatic-analysis.js';
import {transcriptPrimerCandidates} from '../shared/transcript-primers.js';
import {orfCandidateDisclosure} from '../shared/orf-candidate-presentation.js';
import {AutomaticPresentationContext,useResultPresentation} from '../src/automatic-result-presentation-context.js';
import {useWorkspaceField} from '../src/use-workspace-field.js';
import {automaticPresentationValue,updateAutomaticPresentation} from '../shared/automatic-result-presentation.js';

// Actual disclosure expressions and ResultList hooks, not the full controller.
// Native JSX is captured; all scientific state below comes from real producers.
const source=(await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8')).replace(/\r\n/g,'\n');
function expression(id,next){const start=source.indexOf(`{result.${id}&&<details`),end=source.indexOf(next,start);assert.ok(start>0&&end>start);return source.slice(start+1,end).trim().slice(0,-1);}
const expressions={orfs:expression('orfs','\n      {result.guides&&'),primers:expression('primers','\n      <details {...disclosure(\'transcript\'')};
const previous=globalThis.__unknownCountBindings;let View;
try{
 globalThis.__unknownCountBindings={React,useResultPresentation,orfCandidateDisclosure};
 const {code}=await transform(automaticCoordinateFixtureImports+`const {React,useResultPresentation,orfCandidateDisclosure}=globalThis.__unknownCountBindings;
 const Fragment=Symbol.for('react.fragment');function capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}
 ${source.slice(source.indexOf('function ResultList('))}
 function Rows(props){globalThis.__unknownCountRows=ResultList(props);return null;}
 export function View({kind,layer}){const result={[kind]:layer},disclosure=()=>({}),selectedPrimerPair=null;
 const select=()=>{throw new Error('An empty result must not select anything');};
 globalThis.__unknownCountTree=kind==='orfs'?(${expressions.orfs}):(${expressions.primers});
 return React.createElement(Rows,{slot:kind,items:layer.candidates,onSelect:select});}`,{loader:'jsx',format:'esm',jsxFactory:'capture',jsxFragment:'Fragment'});
 ({View}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')));
}finally{if(previous===undefined)delete globalThis.__unknownCountBindings;else globalThis.__unknownCountBindings=previous;}
function Harness(props){
 const [record,setRecord]=useWorkspaceField('unknown-count-proof','automatic-result-presentation:studio','input',{});
 const presentation=useMemo(()=>({value:(key,fallback)=>automaticPresentationValue(record,key,fallback),set:(key,next,fallback)=>setRecord(prior=>updateAutomaticPresentation(prior,key,next,fallback)),detail:()=>({open:false})}),[record,setRecord]);
 return React.createElement(AutomaticPresentationContext.Provider,{value:presentation},React.createElement(View,props));
}
const text=node=>Array.isArray(node)?node.map(text).join(''):node&&typeof node==='object'?text(node.children):node==null?'':String(node);
const nodes=node=>Array.isArray(node)?node.flatMap(nodes):node&&typeof node==='object'?[node,...nodes(node.children)]:[];
const sequence='A'.repeat(100),state={genome:'custom',chrom:'local',start:0,sequence,reference:sequence};
const cases=[
 {name:'context-dependent ORF termination is unresolved, not zero candidates',kind:'orfs',make:()=>enumerateOrfs(sequence,{geneticCode:27}),status:'unresolved',unknown:true},
 {name:'unsupported ORF code is not a completed zero search',kind:'orfs',make:()=>enumerateOrfs(sequence,{geneticCode:9999}),status:'unsupported',unknown:true},
 {name:'missing genomic primer target is unresolved, not zero geometry',kind:'primers',make:()=>primerCandidates(sequence,null),status:'unresolved',unknown:true},
 {name:'missing transcript template is unresolved, not zero geometry',kind:'primers',make:()=>transcriptPrimerCandidates(state,null,{start:30,end:40}),status:'unresolved',unknown:true},
 {name:'completed ORF zero remains a known zero',kind:'orfs',make:()=>enumerateOrfs(sequence),status:'ready',unknown:false},
 {name:'bounded insufficient primer flanks retain known zero',kind:'primers',make:()=>primerCandidates(sequence,{start:0,end:100}),status:'insufficient-flanks',unknown:false},
];
for(const entry of cases)test('actual empty result summary: '+entry.name,async()=>{
 const prior={act:globalThis.IS_REACT_ACT_ENVIRONMENT,tree:globalThis.__unknownCountTree,rows:globalThis.__unknownCountRows};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const layer=entry.make(),original=structuredClone(layer);assert.equal(layer.status,entry.status);assert.equal(layer.candidates.length,0);assert.equal(layer.total,entry.unknown?undefined:0);
 const canvas={width:20,height:20},root=createRoot(canvas);
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(Harness,{kind:entry.kind,layer})));
  const tree=globalThis.__unknownCountTree,summary=text(nodes(tree).find(node=>node.type==='summary')).replace(/\s+/g,' ').trim();
  if(entry.unknown){assert.match(summary,/total (?:unknown|unavailable|not recorded)/i,'missing scientific total must not be presented as zero');assert.ok(summary.includes(entry.status),'collapsed summary must retain unresolved/unsupported status');assert.ok(text(tree).includes(layer.reason));}
  else assert.match(summary,/\b0\b/,'known completed count must remain visible');
  assert.equal(nodes(globalThis.__unknownCountRows).filter(node=>node.type==='li').length,0);assert.deepEqual(layer,original,'presentation does not invent or mutate scientific output');
 }finally{await act(async()=>root.unmount());for(const[key,value]of Object.entries({IS_REACT_ACT_ENVIRONMENT:prior.act,__unknownCountTree:prior.tree,__unknownCountRows:prior.rows})){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
});
