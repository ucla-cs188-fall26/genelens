import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {createReferenceAnchor} from '../shared/coordinate-model.js';
import {broadHighlightContext,prepareBroadHighlight,broadHighlightMarks} from '../shared/broad-highlight.js';
import {exportAnnotationBed} from '../shared/annotation-export.js';
const loaded=(genome='custom',chrom='FASTA|local_contig',start=100)=>applyAction(initialState(),{id:'load',type:'load',payload:{genome,chrom,start,sequence:'ACGT'.repeat(5),source:'SIMULATED'}});
const annotate=(state,start=2,end=8)=>applyAction(state,{id:'h',type:'annotation',payload:prepareBroadHighlight({context:broadHighlightContext(state,state.chrom,state.genome==='custom'?state.sequence.length:1000,'w'),start,end},state,'w',{color:'#66dfb1'})});

test('custom rod local offsets create canonical project anchor at nonzero origin without changing DNA or inventing reference',()=>{
 const state=loaded(),saved=annotate(state),a=saved.annotations[0];assert.equal(saved.sequence,state.sequence);assert.equal(a.anchor.domain,'project');assert.equal(a.anchor.assembly,'custom');assert.equal(a.anchor.contig,state.chrom);assert.deepEqual([a.start,a.end],[2,8]);assert.ok(a.anchor.segments.length);
 assert.deepEqual(broadHighlightMarks(saved,state.chrom,20).map(({start,end,absoluteStart,absoluteEnd})=>[start,end,absoluteStart,absoluteEnd]),[[2,8,102,108]]);assert.match(exportAnnotationBed(saved,'w'),/project-w\t2\t8/);assert.doesNotMatch(exportAnnotationBed(saved,'w'),/FASTA\|local_contig\t102\t108/);
 const clipped=prepareBroadHighlight({context:broadHighlightContext(state,state.chrom,20,'w'),start:-4,end:30},state,'w');assert.deepEqual([clipped.anchor.start,clipped.anchor.end],[0,20]);assert.equal(broadHighlightContext(state,'different',20,'w'),null);
});

test('real model replacement gaps and interior insert affinity match existing BED project pieces, not bounding intervals',()=>{
 const initial=annotate(loaded()),replaced=applyAction(initial,{id:'replace',type:'edit',payload:{start:4,end:6,sequence:'TTT'}}),marks=broadHighlightMarks(replaced,replaced.chrom,replaced.sequence.length);
 assert.deepEqual(marks.map(({start,end})=>[start,end]),[[2,4],[7,9]]);const bed=exportAnnotationBed(replaced,'w');assert.match(bed,/project-w\t2\t4/);assert.match(bed,/project-w\t7\t9/);assert.doesNotMatch(bed,/project-w\t2\t9/);
 const inserted=applyAction(initial,{id:'insert',type:'edit',payload:{start:4,end:4,sequence:'TT'}}),parts=broadHighlightMarks(inserted,inserted.chrom,inserted.sequence.length);assert.equal(parts.reduce((sum,p)=>sum+p.end-p.start,0),8,'Established interior insertion affinity includes inserted bases');assert.match(exportAnnotationBed(inserted,'w'),/project-w\t2\t10/);
 const reversed={...initial,sequenceRevision:{...initial.sequenceRevision,segments:initial.sequenceRevision.segments.map(piece=>({...piece,orientation:'-'}))}};assert.deepEqual(broadHighlightMarks(reversed,reversed.chrom,20).map(({start,end})=>[start,end]),[[2,8]],'Project coordinates do not become reference coordinates when source orientation is reversed');
});

test('reference and imported-project highlights retain actual assembly offsets; strict custom reference validation is unchanged',()=>{
 const state=loaded('hg38','chr2',100),project=applyAction(state,{id:'project',type:'annotation',payload:{kind:'highlight',start:2,end:8,label:'Imported local target'}});assert.deepEqual(broadHighlightMarks(project,'chr2',1000).map(({start,end})=>[start,end]),[[102,108]]);
 const reference=annotate(state,700,800);assert.equal(reference.annotations[0].anchor.domain,'reference');assert.deepEqual(broadHighlightMarks(reference,'chr2',1000).map(({start,end})=>[start,end]),[[700,800]]);assert.deepEqual(broadHighlightMarks(reference,'chr1',1000),[]);assert.equal(reference.sequence,state.sequence);
 const reversed={...project,sequenceRevision:{...project.sequenceRevision,segments:project.sequenceRevision.segments.map(piece=>({...piece,orientation:'-'}))}};assert.deepEqual(broadHighlightMarks(reversed,'chr2',1000),[],'Unknown/reversed reference placement is not fabricated');
 assert.throws(()=>createReferenceAnchor({domain:'reference',kind:'interval',assembly:'custom',contig:'sequence',start:0,end:2}),/valid reference/);
});

test('captured project highlight rejects changed owner, revision, source version or origin instead of rebasing a stale gesture',()=>{
 const state=loaded(),target={context:broadHighlightContext(state,state.chrom,20,'w'),start:2,end:8};for(const [current,id] of [[state,'other'],[{...state,start:200},'w'],[{...state,sourceVersion:'new release'},'w'],[applyAction(state,{id:'changed',type:'edit',payload:{start:0,end:1,sequence:'T'}}),'w']])assert.throws(()=>prepareBroadHighlight(target,current,id),/changed/);
 assert.throws(()=>prepareBroadHighlight({...target,context:{...target.context,domain:'reference'}},state,'w'),/valid reference/);assert.throws(()=>prepareBroadHighlight({...target,start:5,end:5},state,'w'),/nonempty/);assert.equal(state.annotations.length,0);
});

test('actual App broad-highlight callback dispatches project model payload and rejects stale gesture before any action',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),start=app.indexOf('onReferenceHighlight={target => {'),end=app.indexOf('\n                          }}',start);assert.ok(start>=0&&end>start);const expression=app.slice(start+'onReferenceHighlight={'.length,end)+'\n}';
 const state=loaded(),calls=[],errors=[],workRef={current:{id:'w',state}},env={prepareBroadHighlight,workRef,color:'#66dfb1',activeStrand:'-',action:async(type,payload)=>{calls.push({type,payload});workRef.current.state=applyAction(workRef.current.state,{id:'saved',type,payload});},fail:message=>errors.push(message)};
 const save=Function(...Object.keys(env),`return (${expression});`)(...Object.values(env)),target={context:broadHighlightContext(state,state.chrom,20,'w'),start:2,end:8};await save(target);assert.equal(calls.length,1);assert.equal(calls[0].payload.anchor.domain,'project');assert.equal(calls[0].payload.anchor.strand,'-');assert.equal(workRef.current.state.sequence,state.sequence);workRef.current={id:'other',state};await save(target);assert.equal(calls.length,1);assert.match(errors[0],/changed/);
});
