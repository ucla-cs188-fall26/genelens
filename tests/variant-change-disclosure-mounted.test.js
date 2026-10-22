import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {scopedVariantConsequences} from '../shared/variant-consequences.js';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';

const require=createRequire(import.meta.url),reactURL=pathToFileURL(require.resolve('react')).href;
// One actual literal MNV changes 101 codons. This is inside the existing
// variant, transcript, coding-work and result-byte budgets, not a fabricated
// UI result or modified scientific producer.
function produced(){const reference='ATG'+'AAA'.repeat(101)+'TAA',state={genome:'custom',chrom:'SIMULATED-changes',start:0,reference,sequence:reference},transcript={id:'SIMULATED-TX',version:'declared-v1',genome:state.genome,chrom:state.chrom,strand:'+',cdsStart:0,cdsEnd:reference.length,geneticCode:1,exons:[{start:0,end:reference.length}]},variant={id:'SIMULATED-MNV',genome:state.genome,chrom:state.chrom,start:3,reference:'AAA'.repeat(101),alternates:['CCC'.repeat(101)],sourceTrack:'SIMULATED-source',sourceVersion:'source-v1',filter:['PASS'],quality:42,genotype:{sample:'SIMULATED-sample',alleles:[1],phased:false}};const original=structuredClone({state,transcript,variant}),result=scopedVariantConsequences(state,[transcript],[variant],variant.genotype.sample);assert.equal(result.status,'ready');assert.equal(result.capped,false);assert.equal(result.interpretations.length,1);assert.equal(result.interpretations[0].transcripts.length,1);const changes=result.interpretations[0].transcripts[0].consequences.changes;assert.equal(changes.length,101);assert.deepEqual(changes[100],{residue:102,before:'AAA',after:'CCC',beforeAminoAcid:'K',afterAminoAcid:'P',type:'amino-acid-changing'});assert.ok(Buffer.byteLength(JSON.stringify(result))<result.workload.maxResultBytes);assert.deepEqual({state,transcript,variant},original);return result;}

let serial=0;
async function mounted(run){const key='__variantChangeHost'+(++serial),host=createMountedNativeHost(),prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis[key]=host;let root;
 try{
  // Preserve the actual context/hooks and native details event handler. Only
  // its literal native createElement output joins the same native host as JSX.
  let context=await readFile(new URL('../src/automatic-result-presentation-context.js',import.meta.url),'utf8');assert.equal(context.split("React.createElement('details',").length,2);context=context.replace("from 'react'",`from ${JSON.stringify(reactURL)}`).replace("React.createElement('details',","native('details',");context+=`\nconst native=globalThis[${JSON.stringify(key)}].create;`;
  const contextURL='data:text/javascript;base64,'+Buffer.from(context).toString('base64');let source=await readFile(new URL('../src/VariantConsequenceResults.jsx',import.meta.url),'utf8');source=source.replace("from 'react'",`from ${JSON.stringify(reactURL)}`).replace("from './automatic-result-presentation-context.js'",`from ${JSON.stringify(contextURL)}`);source+=`\nconst native=globalThis[${JSON.stringify(key)}].create;`;const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'native'}),View=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default,result=produced(),original=structuredClone(result),canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(View,{result})));await run({nodes:()=>host.snapshot().children,result});assert.deepEqual(result,original,'presentation and pagination cannot change retained scientific results');
 }finally{if(root)await act(async()=>root.unmount());delete globalThis[key];if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
const text=node=>node.children.join('').replace(/\s+/g,' ').trim();
const residues=nodes=>nodes.filter(node=>node.type==='li'&&/^Residue \d+:/.test(text(node)));

test('producer-backed 101-change result distinguishes retained, displayed and remaining counts',()=>mounted(async f=>{
 const nodes=f.nodes();assert.equal(residues(nodes).length,100,'initial display budget remains100');assert.ok(nodes.some(node=>text(node).includes('101 changed codons')),'actual scientific total is retained');assert.ok(nodes.some(node=>/101 retained.*100 displayed.*1 remaining/.test(text(node))),'bounded conventional list must disclose exact retained/displayed/remaining domains');
}));

test('actual consequence component exposes the retained last codon through bounded conventional pagination',()=>mounted(async f=>{
 const first=f.nodes();assert.equal(residues(first).length,100);assert.equal(residues(first).some(node=>/^Residue 102:/.test(text(node))),false);const next=first.find(node=>node.type==='button'&&text(node)==='Next codon changes');assert.ok(next,'retained changes beyond100 need an actual accessible next-page control');await act(async()=>next.props.onClick());const rows=residues(f.nodes());assert.equal(rows.length,1,'second page contains the one retained remainder, not a raised render cap');assert.equal(text(rows[0]),'Residue 102: AAA (K) → CCC (P) · amino-acid-changing');assert.equal(f.result.scope.sample,'SIMULATED-sample');assert.equal(f.result.records[0].sourceVersion,'source-v1');assert.equal(f.result.interpretations[0].transcripts[0].transcriptVersion,'declared-v1');
}));
