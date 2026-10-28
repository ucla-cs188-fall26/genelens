import {automaticCoordinateFixtureImports} from './helpers/automatic-coordinate-fixture-imports.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {transform} from 'esbuild';
import {enumerateOrfs} from '../shared/local-orfs.js';
import {orfCandidateDisclosure} from '../shared/orf-candidate-presentation.js';

const source=(await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8')).replace(/\r\n/g,'\n');
const start=source.indexOf('function ResultList(');
assert.ok(start>0);
const body=source.slice(start);
assert.match(source,/import \{orfCandidateDisclosure\} from '\.\.\/shared\/orf-candidate-presentation\.js'/);
const {code}=await transform(automaticCoordinateFixtureImports+body+`\nconst Fragment=Symbol.for('react.fragment');
function capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}
const useResultPresentation=()=>({value:(_key,fallback)=>fallback,set(){},detail(){return {};}});
const orfCandidateDisclosure=globalThis.__orfDisclosure;
export function Mounted(props){globalThis.__orfRows=ResultList(props);return null;}`,{loader:'jsx',format:'esm',jsxFactory:'capture',jsxFragment:'Fragment'});
const priorDisclosure=globalThis.__orfDisclosure;
let Mounted;
try{globalThis.__orfDisclosure=orfCandidateDisclosure;({Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')));}
finally{if(priorDisclosure===undefined)delete globalThis.__orfDisclosure;else globalThis.__orfDisclosure=priorDisclosure;}
const text=node=>typeof node==='string'?node:typeof node==='number'?String(node):node&&typeof node==='object'?(node.children||[]).map(text).join(' '):'';
const all=(node,predicate)=>!node||typeof node!=='object'?[]:[...(predicate(node)?[node]:[]),...(node.children||[]).flatMap(child=>all(child,predicate))];

test('actual ORF rows expose computed frames/code and distinct termination reasons in both layouts without changing picks',async()=>{
 const previous={tree:globalThis.__orfRows,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const options={minLength:3,strands:['+'],frames:[1,2,3]};
 const cases=[
  {sequence:'ATGAAATAA',options,expected:'observed in-frame stop'},
  {sequence:'AATGAAATAA',options,expected:'observed in-frame stop'},
  {sequence:'AAATGAAATAA',options,expected:'observed in-frame stop'},
  {sequence:'ATGAAANNNTAA',options,expected:'uncertain end at ambiguous triplet'},
  {sequence:'ATGAAA',options,expected:'partial end at supplied sequence boundary'},
  {sequence:'ATGAAA',options:{...options,circular:true},expected:'partial end at circular circuit limit'},
  {sequence:'TTATTTCAT',options:{...options,strands:['-']},expected:'observed in-frame stop'},
 ];
 const computed=cases.map(entry=>({...entry,result:enumerateOrfs(entry.sequence,entry.options)}));
 assert.deepEqual(computed.slice(0,3).map(entry=>entry.result.candidates[0].frame),[1,2,3]);
 try{for(const layout of ['studio','immersive']){
  const canvas={width:20,height:20},root=createRoot(canvas),picks=[];
  try{
   await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
   for(const entry of computed){
    const items=entry.result.candidates,snapshot=JSON.stringify(items);assert.ok(items.length);
    await act(async()=>root.render(React.createElement(Mounted,{layout,slot:'orfs',items,onSelect:(...args)=>picks.push(args)})));
    const tree=globalThis.__orfRows,disclosures=all(tree,node=>node.props.className==='orf-candidate-disclosure');
    assert.equal(disclosures.length,items.length);
    for(let i=0;i<items.length;i++){assert.ok(text(disclosures[i]).includes(`Frame ${items[i].frame}`));assert.ok(text(disclosures[i]).includes(`genetic code ${items[i].geneticCode}`));assert.ok(text(disclosures[i]).includes(entry.expected));}
    const pick=all(tree,node=>node.type==='button')[0];pick.props.onClick({ctrlKey:false});pick.props.onClick({ctrlKey:true});
    assert.equal(picks.at(-2)[0],items[0]);assert.deepEqual(picks.at(-2)[1],{zoom:false});assert.equal(picks.at(-1)[0],items[0]);assert.deepEqual(picks.at(-1)[1],{zoom:true});
    assert.equal(JSON.stringify(items),snapshot,'Presentation must not change scanner metadata or segmented coordinates');
   }
   await act(async()=>root.render(React.createElement(Mounted,{layout,slot:'primers',items:computed[0].result.candidates,onSelect(){}})));
   assert.equal(all(globalThis.__orfRows,node=>node.props.className==='orf-candidate-disclosure').length,0,'Other result families do not inherit ORF labels');
   const legacy={id:'legacy-orf',start:0,end:6};
   await act(async()=>root.render(React.createElement(Mounted,{layout,slot:'orfs',items:[legacy],onSelect(){}})));
   const legacyDisclosure=text(all(globalThis.__orfRows,node=>node.props.className==='orf-candidate-disclosure')[0]);
   assert.equal(legacyDisclosure,'Frame unavailable (strand unavailable) · genetic code unavailable · termination not recorded');
   assert.doesNotMatch(legacyDisclosure,/observed in-frame stop|forward strand|supplied sequence boundary/);
   assert.deepEqual(legacy,{id:'legacy-orf',start:0,end:6},'Missing metadata is not synthesized into the legacy record');
  }finally{await act(async()=>root.unmount());}
 }}finally{if(previous.tree===undefined)delete globalThis.__orfRows;else globalThis.__orfRows=previous.tree;if(previous.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous.act;}
});
