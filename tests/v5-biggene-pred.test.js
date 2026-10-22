import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeEvidence} from '../shared/evidence.js';
import {geneExons} from '../shared/gene-annotation.js';
import {transcriptModel,transcriptContext} from '../shared/automatic-analysis.js';
import {transcriptDisplaySegments} from '../shared/transcript-display.js';

const context={assembly:'custom',chrom:'chrS',track:'SIMULATED-bigGenePred',family:'gene',format:'bigGenePred',sourceVersion:'synthetic-v1',fetchedAt:'2026-10-22T00:00:00Z'};
const row=(strand='+')=>({chrom:'chrS',chromStart:100,chromEnd:120,name:'TX-SYNTHETIC',name2:'Synthetic transcript',strand,score:0,thickStart:102,thickEnd:117,reserved:0,blockCount:2,blockSizes:'6,8,',chromStarts:'0,12,',cdsStartStat:'cmpl',cdsEndStat:'cmpl',exonFrames:strand==='+'?'0,1,':'2,0,',type:'protein_coding',geneName:'SYNTHETIC-GENE',geneName2:'Synthetic',geneType:'protein_coding'});

for(const strand of ['+','-'])test(`bigGenePred ${strand}: real normalized evidence retains genomic blocks, CDS phase and display provenance`,()=>{
  const raw=row(strand),before=structuredClone(raw),feature=normalizeEvidence(raw,context);
  assert.deepEqual(geneExons(feature),[{start:100,end:106},{start:112,end:120}]);
  const model=transcriptModel(feature);assert.ok(model);assert.equal(model.format,'bigGenePred');
  assert.equal(model.status,'ready');assert.equal(model.partial,false);
  assert.equal(model.cdsStart,102);assert.equal(model.cdsEnd,117);
  assert.deepEqual(model.exonFrames,strand==='+'?[0,1]:[2,0]);
  assert.deepEqual(model.cdsSegments.map(({start,end,phase,sourceFrame})=>({start,end,phase,sourceFrame})),strand==='+'?[{start:102,end:106,phase:0,sourceFrame:0},{start:112,end:117,phase:2,sourceFrame:1}]:[{start:102,end:106,phase:1,sourceFrame:2},{start:112,end:117,phase:0,sourceFrame:0}]);
  const sequence='CC'+(strand==='+'?'ATGG':'TTAA')+'AAAAAA'+(strand==='+'?'CTTAA':'GCCAT')+'CCC';
  const translated=transcriptContext({genome:'custom',chrom:'chrS',start:100,sequence,reference:sequence},model);
  assert.equal(translated.status,'ready');assert.equal(translated.cds,'ATGGCTTAA');assert.equal(translated.protein,'MA*');
  const parts=transcriptDisplaySegments(feature);
  assert.deepEqual(parts.map(part=>[part.start,part.end,part.segmentType]),strand==='+'?[[100,102,'5′ UTR'],[102,106,'CDS'],[112,117,'CDS'],[117,120,'3′ UTR']]:[[100,102,'3′ UTR'],[102,106,'CDS'],[112,117,'CDS'],[117,120,'5′ UTR']]);
  assert.deepEqual(parts.filter(part=>part.segmentType==='CDS').map(part=>part.details.phase),strand==='+'?[0,2]:[1,0]);
  assert.ok(parts.every(part=>part.provenance.sourceVersion==='synthetic-v1'&&part.details.sourceRecord===raw));
  assert.equal(feature.details,raw);assert.deepEqual(raw,before);
});

test('missing frames/completeness and contradictory phase never become ready translation',()=>{
  for(const patch of [{exonFrames:undefined},{exonFrames:'-1,1,'},{exonFrames:'0,2,'},{cdsStartStat:undefined},{cdsEndStat:'incmpl'}]){
    const raw={...row(),...patch},feature=normalizeEvidence(raw,context),model=transcriptModel(feature);
    assert.deepEqual(geneExons(feature),[{start:100,end:106},{start:112,end:120}]);
    assert.ok(model);assert.notEqual(model.status,'ready');assert.ok(model.diagnostics.length);
    assert.equal(transcriptContext({genome:'custom',chrom:'chrS',start:100,sequence:'A'.repeat(20),reference:'A'.repeat(20)},model).status,'unresolved');
    assert.equal(feature.details,raw);
  }
});

test('malformed declared blocks fail closed instead of filtering invalid entries into a plausible transcript',()=>{
  for(const patch of [{chromStarts:'0,bad,'},{blockSizes:'6,'},{blockCount:3},{chromStarts:'0,4,'},{blockSizes:'6,99,'},{thickStart:99},{thickEnd:121},{strand:'.'}]){
    const raw={...row(),...patch},before=structuredClone(raw),feature=normalizeEvidence(raw,context),model=transcriptModel(feature);
    assert.ok(model);assert.equal(model.status,'unresolved');assert.ok(model.diagnostics.length);
    assert.deepEqual(raw,before);assert.equal(feature.details,raw);
    if(['chromStarts','blockSizes','blockCount'].some(key=>Object.hasOwn(patch,key)))assert.deepEqual(geneExons(feature),[]);
  }
});

test('noncoding is declared by equal thick bounds, not annotation status or transcript type',()=>{
  const raw={...row(),thickStart:100,thickEnd:100,exonFrames:'-1,-1,',cdsStartStat:'none',cdsEndStat:'none'},feature=normalizeEvidence(raw,context),model=transcriptModel(feature);
  assert.ok(model);assert.equal(model.status,'noncoding');assert.deepEqual(model.cdsSegments,[]);
  assert.deepEqual(transcriptDisplaySegments(feature).map(part=>part.segmentType),['Noncoding exon','Noncoding exon']);
});

test('ordinary genePred remains unchanged and malformed bigGenePred never masquerades as it',()=>{
  const raw={chrom:'chrS',txStart:100,txEnd:109,name:'GENEPRED',strand:'+',exonStarts:'100,',exonEnds:'109,',cdsStart:100,cdsEnd:109};
  const feature=normalizeEvidence(raw,{...context,format:'genePred'}),before=structuredClone(feature);
  assert.deepEqual(geneExons(feature),[{start:100,end:109}]);assert.equal(transcriptModel(feature).format,'genePred');
  assert.deepEqual(feature,before);
  const malformed=normalizeEvidence({...row(),chromStarts:undefined},context);
  assert.equal(transcriptModel(malformed)?.status,'unresolved');
});

test('projected exon geometry keeps original source model and declared unclipped phases',()=>{
  const feature=normalizeEvidence(row(),context),before=structuredClone(feature);
  const projected={...feature,start:0,end:12,mappedSegments:[{start:0,end:12,referenceStart:103,referenceEnd:115,orientation:'+'}]};
  assert.deepEqual(geneExons(projected),[{start:0,end:3,referenceStart:103,referenceEnd:106},{start:9,end:12,referenceStart:112,referenceEnd:115}]);
  const parts=transcriptDisplaySegments(projected);
  assert.deepEqual(parts.map(part=>[part.start,part.end,part.referenceStart,part.referenceEnd,part.details.phase]),[[0,3,103,106,0],[9,12,112,115,2]]);
  assert.equal(transcriptModel(projected),transcriptModel(feature));
  assert.deepEqual(feature,before);
});

test('declared adapter limits fail explicitly without truncating excessive block declarations',()=>{
  for(const patch of [{blockCount:10001},{chromStarts:'0,'.repeat(100001)}]){
    const raw={...row(),...patch},feature=normalizeEvidence(raw,context);
    assert.deepEqual(geneExons(feature),[]);assert.equal(transcriptModel(feature).status,'unresolved');
    assert.match(transcriptModel(feature).diagnostics.join(' '),/block declaration/);
    assert.equal(feature.details,raw);
  }
});
