import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {reviseSequence,IUPAC_COMPLEMENT} from '../shared/coordinate-model.js';
import {localConsequences} from '../shared/transcript-consequences.js';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
import {transcriptChangePresentation} from '../shared/transcript-change-presentation.js';
const require=createRequire(import.meta.url),rc=s=>[...s].reverse().map(x=>IUPAC_COMPLEMENT[x]).join('');
test('presentation keys distinguish insertion/deletion and preserve legacy ordinal without inventing mapping',()=>{
 const deleted={residue:2,baselineResidue:2,currentResidue:null,alignment:'source-anchored-block-order'},inserted={residue:2,baselineResidue:null,currentResidue:2,alignment:'source-anchored-block-order'};
 assert.notEqual(transcriptChangePresentation(deleted).key,transcriptChangePresentation(inserted).key);
 assert.match(transcriptChangePresentation(deleted).label,/Baseline residue 2.*deleted/);
 assert.equal(transcriptChangePresentation(inserted).label,'Inserted current residue 2');
 assert.equal(transcriptChangePresentation(deleted,200).key,transcriptChangePresentation(deleted,0).key,'mapped identity does not depend on page position');
 assert.equal(transcriptChangePresentation({residue:2},1).label,'Residue 2');
 assert.notEqual(transcriptChangePresentation({residue:2},1).key,transcriptChangePresentation({residue:2},2).key,'legacy duplicates retain distinct row identity');
});
function edit(state,start,end,sequence,id){const operation={start,end,sequence};return {...state,sequenceRevision:reviseSequence(state,operation,id),sequence:state.sequence.slice(0,start)+sequence+state.sequence.slice(end)};}
for(const strand of ['+','-'])for(const consumer of ['working','variant'])test(`${strand} ${consumer} change rows distinguish deleted baseline codon from substituted current codon`,async()=>{
 const reference=strand==='+'?'ATGAAACCCTAA':rc('ATGAAACCCTAA'),state={genome:'custom',chrom:'SIMULATED',start:0,reference,sequence:reference},tx={id:'SIMULATED',strand,geneticCode:1,cdsStart:0,cdsEnd:12,exons:[{start:0,end:12}]};
 let draft=edit(state,strand==='+'?3:6,strand==='+'?6:9,'','delete');
 draft=edit(draft,strand==='+'?3:5,strand==='+'?4:6,strand==='+'?'A':'T','substitute');
 const consequences=localConsequences(draft,tx);assert.equal(consequences.status,'ready');assert.equal(consequences.current.protein,'MT*');assert.equal(consequences.changes.length,2);
 const before=structuredClone(consequences),host=createMountedNativeHost(),keys=[],token=`__changeIdentity_${strand}_${consumer}`,prior=globalThis.IS_REACT_ACT_ENVIRONMENT;let root;
 globalThis[token]={create:(type,props,...children)=>{if(type==='li')keys.push(props?.key);return host.create(type,props,...children);}};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 try{
  const file=consumer==='working'?'WorkingTranscriptDisclosure.jsx':'VariantConsequenceResults.jsx';
  let source=await readFile(new URL('../src/'+file,import.meta.url),'utf8');
  source=source.replace(/from (['"])([^'"]+)\1/g,(_full,_q,spec)=>'from '+JSON.stringify(spec==='react'?pathToFileURL(require.resolve('react')).href:new URL('../src/'+spec.replace(/^\.\//,''),import.meta.url).href));
  source+=consumer==='working'?'\nexport const TestView=DraftCodonChanges;':'\nexport const TestView=CodonChanges;';
  const {code}=await transform(`const native=globalThis[${JSON.stringify(token)}].create;`+source,{loader:'jsx',format:'esm',jsxFactory:'native'}),View=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).TestView;
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(View,{result:{consequences},interpretation:{},entry:{consequences}})));
  const rows=host.snapshot().children.filter(node=>node.type==='li').map(node=>node.children.join(''));
  assert.equal(rows.length,2);assert.equal(new Set(keys.slice(-2)).size,2,'actual rendered keys must distinguish deleted and current residue2');
  assert.match(rows[0],/Baseline residue 2.*deleted/i);assert.match(rows[1],/Baseline residue 3.*current residue 2/i);
  assert.deepEqual(consequences,before);
 }finally{if(root)await act(async()=>root.unmount());delete globalThis[token];if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});
