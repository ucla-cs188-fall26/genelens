import test from 'node:test';
import assert from 'node:assert/strict';
import {transcriptDisplaySegments,transcriptDisplayIdentity,transcriptSourceIdentity,transcriptDisplayLabel,prioritizeTranscripts} from '../shared/transcript-display.js';

const feature=()=>({id:'source-record',name:'GENE',strand:'+',anchor:{coordinateDomain:'reference',assembly:'hg38',contig:'chr1',start0:100,end0:200,revision:'source-v1'},details:{name:'tx1',exonStarts:'100,160,',exonEnds:'130,200,',cdsStart:110,cdsEnd:180}});
test('genePred parts distinguish exact CDS/UTR/source exon identity without inventing phase',()=>{
  const f=feature(),before=structuredClone(f),parts=transcriptDisplaySegments(f);
  assert.deepEqual(parts.map(p=>[p.start,p.end,p.segmentType]),[[100,110,'5′ UTR'],[110,130,'CDS'],[160,180,'CDS'],[180,200,'3′ UTR']]);
  assert(parts.every(p=>p.transcriptId==='tx1'&&p.details.phase===null&&p.sourceFeatureAnchor===f.anchor));
  assert.equal(parts[2].details.exonOrdinal,2);assert.equal(parts[2].anchor.start,160);assert.equal(parts[2].anchor.end,180);assert.deepEqual(f,before);
});
test('unknown coding bounds are not noncoding/UTR; declared equal bounds are noncoding',()=>{
  const f=feature();delete f.details.cdsStart;delete f.details.cdsEnd;
  assert(transcriptDisplaySegments(f).every(p=>p.kind==='Exon (coding unknown)'));
  f.details.cdsStart=100;f.details.cdsEnd=100;assert(transcriptDisplaySegments(f).every(p=>p.kind==='Noncoding exon'));
  f.details.cdsStart='';f.details.cdsEnd='';assert(transcriptDisplaySegments(f).every(p=>p.kind==='Exon (coding unknown)'));
});
test('negative transcript retains declared phases and separately annotated terminal stop, including partial status',()=>{
  const f=feature();f.strand='-';f.details.transcriptModel={id:'minus',status:'partial',strand:'-',exons:[{start:100,end:130},{start:160,end:200}],cdsStart:113,cdsEnd:180,cdsSegments:[{start:113,end:130,phase:1,sourceRecordId:'cdsA'},{start:160,end:180,phase:2,sourceRecordId:'cdsB'}],stopCodonSegments:[{start:110,end:113}]};
  const p=transcriptDisplaySegments(f);assert.deepEqual(p.map(p=>p.kind),['3′ UTR','Stop codon','CDS','CDS','5′ UTR']);
  assert.equal(p[2].details.phase,1);assert.equal(p[2].details.phaseSource.sourceRecordId,'cdsA');assert.equal(p[3].details.phase,2);assert.equal(p[0].details.exonOrdinal,2);assert.equal(p[0].details.transcriptStatus,'partial');assert.equal(transcriptDisplayIdentity(f),'minus');
});
test('deleted/inserted projection keeps source boundary and phase provenance; clips without fabricating coverage',()=>{
  const f=feature();f.mappedSegments=[{referenceStart:100,referenceEnd:120,start:500,end:520},{referenceStart:125,referenceEnd:200,start:530,end:605}];
  const p=transcriptDisplaySegments(f);assert.deepEqual(p.map(p=>[p.start,p.end,p.referenceStart,p.referenceEnd]),[[500,510,100,110],[510,520,110,120],[530,535,125,130],[565,585,160,180],[585,605,180,200]]);
  assert.equal(p[2].details.sourceSegment.start,110);assert.equal(p[2].referenceAnchor.start,125);assert.equal(p[2].referenceAnchor.end,130);
  f.mappedSegments=[];assert.deepEqual(transcriptDisplaySegments(f),[]);
});
test('explicit reverse projection maps bounds without reversing immutable biological strand or source phase',()=>{
  const f=feature();f.mappedSegments=[{referenceStart:100,referenceEnd:200,start:500,end:600,orientation:'-'}];
  const p=transcriptDisplaySegments(f);assert.deepEqual(p.map(p=>[p.start,p.end]),[[590,600],[570,590],[520,540],[500,520]]);assert(p.every(p=>p.strand==='+'&&p.projectionOrientation==='-'));assert.equal(p[0].anchor.start,100);
});
test('same gene different source transcript IDs are not collapsed and unknown internal coding gaps stay unknown',()=>{
  const f=feature(),other=feature();other.details.name='tx2';assert.notEqual(transcriptDisplayIdentity(f),transcriptDisplayIdentity(other));
  f.details.transcriptModel={id:'gapped',status:'unresolved',strand:'+',exons:[{start:100,end:130}],cdsSegments:[{start:105,end:110,phase:0},{start:120,end:125,phase:2}]};
  const p=transcriptDisplaySegments(f);assert.equal(p.find(p=>p.start===110).kind,'Exon (coding unknown)');assert.equal(p.find(p=>p.start===120).details.phase,2);
});
test('unresolved empty CDS does not assert noncoding and picked descriptions disclose diagnostics',()=>{
  const f=feature();f.details.transcriptModel={id:'unresolved',status:'unresolved',strand:'+',exons:[{start:100,end:130}],cdsStart:100,cdsEnd:100,cdsSegments:[],diagnostics:['Transcript hierarchy missing.']};
  const [part]=transcriptDisplaySegments(f);assert.equal(part.kind,'Exon (coding unknown)');assert.match(part.description,/Model status: unresolved.*Transcript hierarchy missing/);assert.deepEqual(part.details.diagnostics,['Transcript hierarchy missing.']);
});
test('idless same-name same-locus alternative selection retains exact source identity, never display-label identity',()=>{
  const records=['tx1','tx2','tx3'].map(name=>{const f=feature();delete f.id;f.details.name=name;return f;});
  const selected=records[2],label=transcriptDisplayLabel(selected);assert.equal(label,'GENE · tx3 · source-v1');assert.equal(selected.name,'GENE');
  assert.deepEqual(prioritizeTranscripts(records,{...selected},2),[selected,records[0]]);
  assert.deepEqual(prioritizeTranscripts(records,transcriptDisplaySegments(selected)[0],2),[selected,records[0]]);
});
test('same accession and locus from distinct tracks/releases retain separate identity and exact picked backlink',()=>{
  const records=[['trackA','v1'],['trackB','v1'],['trackB','v2']].map(([track,sourceVersion])=>({...feature(),id:`record-${track}`,provenance:{source:'UCSC',track,sourceVersion}}));
  assert.equal(new Set(records.map(transcriptSourceIdentity)).size,3);assert.equal(new Set(records.map(transcriptDisplayIdentity)).size,1);
  for(const record of records){const part=transcriptDisplaySegments(record)[0];assert.equal(part.sourceRecordKey,transcriptSourceIdentity(record));assert.deepEqual(part.provenance,record.provenance);assert.deepEqual(prioritizeTranscripts(records,part,1),[record]);assert.match(transcriptDisplayLabel(record),new RegExp(record.provenance.track));}
  const unnormalized=records.map(({id,provenance,...record})=>({...record,transcriptSource:{track:provenance.track,sourceVersion:provenance.sourceVersion}}));assert.equal(new Set(unnormalized.map(transcriptSourceIdentity)).size,3);
});
