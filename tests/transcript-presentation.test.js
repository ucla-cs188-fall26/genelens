import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mergeTranscriptDisplayRecords,transcriptSpanSegments} from '../shared/transcript-presentation.js';
import {transcriptDisplaySegments,transcriptSourceIdentity,prioritizeTranscripts} from '../shared/transcript-display.js';

const gene={id:'gene',name:'GENE',start:100,end:120,anchor:{assembly:'hg38',contig:'chr1',start0:100,end0:120,coordinateDomain:'reference'},details:{name:'TX',txStart:100,txEnd:120,exonStarts:[100],exonEnds:[120],cdsStart:100,cdsEnd:120},transcriptSource:{track:'import-1',source:'User import',sourceVersion:'v1'}};
test('split imported transcript retains both source-backed spans and never covers inserted bases',()=>{
  const left={start:100,end:110,referenceStart:100,referenceEnd:110};
  const right={start:115,end:125,referenceStart:110,referenceEnd:120};
  const fragments=[left,right].map((segment,index)=>({...gene,id:`gene:display:${index}`,sourceRecordId:'gene',start:segment.start,end:segment.end,mappedSegments:[segment]}));
  const before=structuredClone(fragments),merged=mergeTranscriptDisplayRecords([...fragments,fragments[0]]);
  assert.equal(merged.length,1);
  assert.deepEqual(transcriptSpanSegments(merged[0]),[left,right]);
  assert.equal(transcriptSpanSegments(merged[0]).some(span=>span.start<115&&span.end>110),false);
  assert.deepEqual(transcriptDisplaySegments(merged[0]).map(({start,end})=>({start,end})),[{start:100,end:110},{start:115,end:125}]);
  assert.deepEqual(fragments,before);
  assert.equal(transcriptSourceIdentity(fragments[1]),transcriptSourceIdentity(merged[0]));
  const unrelated=Array.from({length:4},(_,i)=>({...gene,id:`other-${i}`}));
  assert.equal(prioritizeTranscripts([...unrelated,...merged],fragments[1],2)[0],merged[0]);
});
test('identical transcript names across sources stay distinct and empty mappings stay absent',()=>{
  const other={...gene,transcriptSource:{...gene.transcriptSource,track:'import-2'}};
  assert.equal(mergeTranscriptDisplayRecords([gene,other]).length,2);
  assert.deepEqual(transcriptSpanSegments({...gene,mappedSegments:[]}),[]);
  assert.deepEqual(transcriptSpanSegments(gene),[{start:100,end:120}]);
});
test('mapped detailed transcript retains richer exon metadata than matching overview record',()=>{
  const overview={...gene,details:{...gene.details,exonStarts:[],exonEnds:[]}};
  const mapped={...gene,mappedSegments:[{start:105,end:125,referenceStart:100,referenceEnd:120}]};
  const [merged]=mergeTranscriptDisplayRecords([overview,mapped]);
  assert.deepEqual(merged.details.exonStarts,[100]);
  assert.deepEqual(transcriptSpanSegments(merged),mapped.mappedSegments);
  assert.deepEqual(transcriptDisplaySegments(merged).map(({start,end})=>({start,end})),[{start:105,end:125}]);
});
