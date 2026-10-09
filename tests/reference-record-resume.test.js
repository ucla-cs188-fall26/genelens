import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {normalizeEvidence} from '../shared/evidence.js';
import {recoverResumeTarget} from '../shared/session-resume.js';
import {recordReferenceAnchor} from '../shared/record-reference-anchor.js';
import {independentSignalScales,validateSharedSignalScale} from '../shared/shared-signal-scale.js';
function fixture(record){
  const initial=applyAction(initialState(),{id:'source',type:'load',payload:{genome:'hg38',chrom:'chr1',start:1000,sequence:'ACGT'.repeat(30),source:'UCSC',tracks:[]}});
  const event={id:'insert',revision:1,type:'edit',payload:{start:10,end:10,sequence:'AAA'}};
  const work={initial,state:applyAction(initial,event),events:[event],revision:1};
  return {work,saved:{revision:0,sequenceRevision:'source',genome:'hg38',chrom:'chr1',start:1000,range:{start:50,end:58},selected:record,view:{center:1054.5}}};
}
const evidence=(start=1050,end=1058)=>normalizeEvidence({chromStart:start,chromEnd:end,name:'Source feature',value:0},{assembly:'hg38',chrom:'chr1',track:'measured',sourceVersion:'v1',family:'signal'});
test('both actual reference contracts are read without using displayed coordinates or mutating source',()=>{
  const record=evidence(),original=structuredClone(record);record.start=1060;
  assert.equal(recordReferenceAnchor(record).start,1050);assert.equal(recordReferenceAnchor(record).end,1058);assert.deepEqual(record.anchor,original.anchor);
  assert.deepEqual(recordReferenceAnchor({anchor:{domain:'reference',assembly:'hg38',contig:'chr1',start:4,end:9}}),{domain:'reference',assembly:'hg38',contig:'chr1',start:4,end:9});
  assert.equal(recordReferenceAnchor({anchor:{coordinateDomain:'reference',assembly:'hg38',contig:'chr1',start0:NaN,end0:9},start:4,end:9}),null);
});
test('resumed source evidence maps its display projection without replacing immutable reference anchor',()=>{
  const selected=evidence(),before=structuredClone(selected),{work,saved}=fixture(selected),result=recoverResumeTarget(saved,work);
  assert.equal(result.status,'resolved');assert.equal(result.selected.start,1053);assert.equal(result.selected.end,1061);assert.deepEqual(result.selected.anchor,before.anchor);assert.equal(result.selected.displayAnchor.domain,'project');assert.equal(result.selected.displayAnchor.start,53);assert.equal(result.selected.referenceAnchor.start,1050);assert.equal(recordReferenceAnchor(result.selected).start,1050);assert.deepEqual(selected,before);
  const repeated=recoverResumeTarget({...saved,revision:1,sequenceRevision:work.state.sequenceRevision.id,selected:result.selected,range:result.range,view:result.view},work);assert.equal(repeated.selected.start,1053);assert.deepEqual(repeated.selected.anchor,before.anchor);
});
test('off-construct and explicit reference selections retain source coordinates',()=>{
  for(const record of [evidence(5000,5010),{name:'Reference annotation',start:1050,end:1058,anchor:{domain:'reference',assembly:'hg38',contig:'chr1',start:1050,end:1058}}]){const {work,saved}=fixture(record),result=recoverResumeTarget(saved,work);assert.equal(result.status,'resolved');assert.deepEqual(result.selected,record);}
});
test('partly disrupted displayed evidence remains unresolved with original source context',()=>{
  const {work,saved}=fixture(evidence());work.events[0].payload={start:54,end:54,sequence:'AAA'};work.state=applyAction(work.initial,work.events[0]);const result=recoverResumeTarget(saved,work);assert.equal(result.status,'unresolved');assert.deepEqual(result.priorContext.selected.anchor,saved.selected.anchor);
});
test('independent off-construct reference survives stale or removed ancillary working range',()=>{
  for(const invalid of [true,false]){
    const record=evidence(5000,5010),{work,saved}=fixture(record);
    saved.view.center=5005;saved.browseLocation={genome:'hg38',chrom:'chr1',start:4900,end:5100};
    if(invalid)saved.range={start:4000,end:4010};
    else{work.events[0].payload={start:45,end:65,sequence:''};work.state=applyAction(work.initial,work.events[0]);}
    const result=recoverResumeTarget(saved,work);assert.equal(result.status,'resolved');assert.deepEqual(result.selected,record);assert.equal(result.range,null);assert.equal(result.rangeRecovery.status,'unresolved');assert.deepEqual(result.priorContext.range,saved.range);
  }
});
test('unknown and matching declared units never implicitly share maxima; explicit locks persist',()=>{
  for(const units of ['unspecified','counts']){const tracks=[{id:'a',signal:true,units,maximum:1},{id:'b',signal:true,units,maximum:100}],result=independentSignalScales(tracks);assert.deepEqual(result.map(track=>track.maximum),[1,100]);assert.ok(result.every(track=>!track.sharedScale));}
  const tracks=[{id:'a',units:'counts',maximum:5,scaleLock:[-5,5]},{id:'b',units:'counts',maximum:5,scaleLock:[-5,5]}];assert.deepEqual(validateSharedSignalScale(tracks,[-5,5]).scaleLock,[-5,5]);assert.deepEqual(independentSignalScales(tracks),tracks);
});
