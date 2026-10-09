import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {exportAnnotationBed} from '../shared/annotation-export.js';
import {exportVariantVcf} from '../shared/variant-export.js';
const source=(sequence='ACGTACGT',start=100)=>applyAction(initialState(),{id:'load',type:'load',payload:{genome:'hg38',chrom:'chr11',start,sequence,source:'UCSC'}});
const annotate=(state,start,end)=>applyAction(state,{id:'note',type:'annotation',payload:{start,end,label:'note'}});
const edit=(state,start,end,sequence)=>applyAction(state,{id:'change',type:'edit',payload:{start,end,sequence}});
const rows=text=>text.split('\n').filter(line=>line&&!line.startsWith('#')).map(line=>line.split('\t'));
test('BED export maps reference offsets and preserves split annotation gaps',()=>{
 let state=annotate(source(),1,7);assert.deepEqual(rows(exportAnnotationBed(state,'p'))[0].slice(0,3),['chr11','101','107']);
 state=edit(state,3,5,'TTT');const output=rows(exportAnnotationBed(state,'p'));
 assert.deepEqual(output.map(row=>row.slice(0,3)),[['chr11','101','103'],['chr11','105','107']]);
});
test('BED export names inserted project coordinates honestly',()=>{
 let state=edit(source(),2,2,'TT');state=annotate(state,2,4);
 assert.deepEqual(rows(exportAnnotationBed(state,'p'))[0].slice(0,3),['project-p','2','4']);
});
test('VCF uses reference coordinates and padding for SNPs and indels',()=>{
 assert.deepEqual(rows(exportVariantVcf(edit(source(),2,3,'A')))[0].slice(0,5),['chr11','103','.','G','A']);
 assert.deepEqual(rows(exportVariantVcf(edit(source(),2,2,'T')))[0].slice(0,5),['chr11','102','.','C','CT']);
 assert.deepEqual(rows(exportVariantVcf(edit(source(),2,3,'')))[0].slice(0,5),['chr11','102','.','CG','C']);
 assert.equal(rows(exportVariantVcf(source())).length,0);
});
test('VCF rejects absent flanks, ambiguity and nonlinear mappings',()=>{
 assert.throws(()=>exportVariantVcf(edit(source(),0,1,'')),/flank/);
 assert.throws(()=>exportVariantVcf(edit(source(),2,2,'N')),/unambiguous/);
 const state=source();state.sequenceRevision.segments[0].orientation='-';assert.throws(()=>exportVariantVcf(state),/Rearranged/);
 assert.deepEqual(rows(exportVariantVcf(edit(source('ACGT',0),0,1,'')))[0].slice(0,5),['chr11','1','.','AC','C']);
});
