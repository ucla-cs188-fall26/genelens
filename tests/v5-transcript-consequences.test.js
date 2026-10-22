import test from 'node:test';
import assert from 'node:assert/strict';
import {reviseSequence,IUPAC_COMPLEMENT} from '../shared/coordinate-model.js';
import {transcriptContext,localConsequences} from '../shared/transcript-consequences.js';

const rc=sequence=>[...sequence].reverse().map(base=>IUPAC_COMPLEMENT[base]).join('');
function edit(state,start,end,sequence,id='edit'){
 const operation={start,end,sequence};
 return {...state,sequenceRevision:reviseSequence(state,operation,id),sequence:state.sequence.slice(0,start)+sequence+state.sequence.slice(end)};
}
function model(strand,start=100,end=112){return {id:'SIMULATED-tx',genome:'custom',chrom:'SIMULATED',strand,geneticCode:1,cdsStart:start,cdsEnd:end,exons:[{start,end}]};}
function full(strand){const sequence=strand==='+'?'ATGAAACCCTAA':rc('ATGAAACCCTAA');return {genome:'custom',chrom:'SIMULATED',start:100,sequence,reference:sequence};}
function pinned(strand){const source=full(strand),sequence=source.sequence.slice(3,9);return {...source,start:103,sequence,reference:sequence,analysisReferenceSegments:[{genome:'custom',chrom:'SIMULATED',start:100,end:103,sequence:source.sequence.slice(0,3)},{genome:'custom',chrom:'SIMULATED',start:109,end:112,sequence:source.sequence.slice(9)}]};}

for(const strand of ['+','-'])for(const edge of ['left','right'])test(`${strand} ${edge} construct-edge insertion inside an exon remains in pinned full CDS`,()=>{
 const state=pinned(strand),position=edge==='left'?0:state.sequence.length,draft=edit(state,position,position,'G'),before=structuredClone(draft);
 const context=transcriptContext(draft,model(strand));
 const genomic=state.analysisReferenceSegments[0].sequence+draft.sequence+state.analysisReferenceSegments[1].sequence;
 assert.equal(context.status,'ready');assert.equal(context.cds,strand==='+'?genomic:rc(genomic));
 assert.equal(context.cds.length,13);assert.equal(context.incompleteCodon,1);
 const consequences=localConsequences(draft,model(strand));assert.equal(consequences.status,'ready');assert.equal(consequences.frameChanged,true);assert.ok(consequences.frameDisruptions.intervals.length>0);
 assert.deepEqual(draft,before,'analysis preserves source, mapping, and pinned flanks');
});
for(const strand of ['+','-'])for(const kind of ['insert','delete'])test(`${strand} in-frame ${kind} does not invent stop gain/loss for the retained source stop`,()=>{
 const state=full(strand),start=strand==='+'?3:kind==='insert'?9:6,end=kind==='insert'?start:start+3;
 const draft=edit(state,start,end,kind==='insert'?(strand==='+'?'GGG':'CCC'):'');
 const result=localConsequences(draft,model(strand));assert.equal(result.status,'ready');assert.equal(result.frameChanged,false);
 assert.equal(result.current.protein,kind==='insert'?'MGKP*':'MP*');
 assert.equal(result.changes.filter(change=>['stop-gained','stop-lost'].includes(change.type)).length,0,'same immutable stop codon must align despite shifted ordinal');
 assert.ok(result.changes.length>0,'actual inserted/deleted amino acid remains disclosed');
});
for(const strand of ['+','-'])test(`${strand} actual CDS edges exclude outer insertions; missing flanks and ambiguity stay unresolved`,()=>{
 const state=full(strand),transcript=model(strand);
 for(const position of [0,state.sequence.length])assert.equal(transcriptContext(edit(state,position,position,'G'),transcript).cds,state.sequence===full('+').sequence?state.sequence:rc(state.sequence));
 assert.equal(transcriptContext({...pinned(strand),analysisReferenceSegments:[]},transcript).status,'unresolved');
 assert.equal(localConsequences(edit(state,4,5,'N'),transcript).status,'unresolved');
});
test('compensating indels retain source-phase disruption even when final frame is restored',()=>{
 for(const strand of ['+','-']){
  const state=full(strand),draft=edit(edit(state,7,8,'','delete'),4,4,'G','insert'),result=localConsequences(draft,model(strand));
  assert.equal(result.status,'ready');assert.equal(result.frameChanged,false);assert.ok(result.frameDisruptions.intervals.length>0);
 }
});
for(const strand of ['+','-'])test(`${strand} actual exon junction excludes junction insertions and retains deleted coding-base consequences`,()=>{
 const sequence='ATGAAANNNCCCTAA',state={genome:'custom',chrom:'SIMULATED',start:100,sequence,reference:sequence},transcript={...model(strand,100,115),exons:[{start:100,end:106},{start:109,end:115}]};
 for(const position of [6,9]){
  const context=transcriptContext(edit(state,position,position,'G'),transcript);
  assert.equal(context.cds,strand==='+'?'ATGAAACCCTAA':rc('ATGAAACCCTAA'));
  assert.equal(localConsequences(edit(state,position,position,'G'),transcript).changes.length,0);
 }
 const context=transcriptContext(edit(state,5,7,''),transcript);
 assert.equal(context.cds,strand==='+'?'ATGAACCCTAA':rc('ATGAACCCTAA'));
 assert.equal(localConsequences(edit(state,5,7,''),transcript).frameChanged,true);
});
for(const strand of ['+','-'])for(const [position,base,type] of [[3,'T','stop-gained'],[9,'C','stop-lost']])test(`${strand} genuine source-codon ${type} remains definitive`,()=>{
 const state=full(strand),offset=strand==='+'?position:state.sequence.length-position-1,replacement=strand==='+'?base:IUPAC_COMPLEMENT[base];
 const result=localConsequences(edit(state,offset,offset+1,replacement),model(strand));
 assert.equal(result.status,'ready');assert.deepEqual(result.changes.map(change=>change.type),[type]);
 assert.equal(result.changes[0].alignment,'retained-source-triplet');
});
test('missing, duplicate and nonmonotone source authority cannot publish resolved codon comparisons',()=>{
 const state=full('+');
 const allInserted=edit(state,0,12,'ATGAAACCCTAAG');
 assert.equal(localConsequences(allInserted,model('+')).status,'unresolved');
 for(const [start,end,replacement] of [[0,3,'GG'],[9,12,'GG']]){
  const result=localConsequences(edit(state,start,end,replacement),model('+'));
  assert.equal(result.status,'unresolved','deleted terminal source cannot establish insertion membership at an exon edge');
  assert.match(result.reason,/membership/);
 }
 for(const starts of [[100,100],[106,100]]){
  const draft={...state,sequenceRevision:{id:'SIMULATED-invalid',segments:starts.map((referenceStart,i)=>({id:`part-${i}`,offset:0,length:6,referenceStart}))}};
  const result=localConsequences(draft,model('+'));
  assert.equal(result.status,'unresolved');assert.match(result.reason,/identit|alignment/i);
  assert.ok(result.frameDisruptions,'phase facts remain available even when comparison is unresolved');
 }
});
