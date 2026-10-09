import test from 'node:test';
import assert from 'node:assert/strict';
import {parseImport} from '../shared/import-format.js';
import {transcriptModel,transcriptContext,runAutomaticAnalysis,localConsequences} from '../shared/automatic-analysis.js';
const parse=text=>parseImport(text,{format:'gff3',assembly:'custom'});
const row=(kind,start,end,strand,phase,attributes)=>['chr','source',kind,start,end,'.',strand,phase,attributes].join('\t');
function example(strand='+'){
  const ranges=strand==='+'?[[1,4,0],[9,13,2]]:[[1,5,2],[10,13,0]];
  return [row('gene',1,13,strand,'.','ID=g'),row('mRNA',1,13,strand,'.','ID=t;Parent=g'),...ranges.flatMap(([start,end,phase])=>[row('exon',start,end,strand,'.','Parent=t'),row('CDS',start,end,strand,phase,'ID=cds;Parent=t')])].join('\n');
}
const state=sequence=>({genome:'custom',chrom:'chr',start:0,sequence,reference:sequence});
test('GFF3 phases validate in transcript order, keeping split codons intact on both strands',()=>{
  for(const strand of ['+','-']){
    const parsed=parse(example(strand)),model=parsed.transcriptModels[0];
    assert.equal(model.status,'ready');assert.equal(model.geneId,'g');
    assert.deepEqual(transcriptModel(parsed.records.at(-1)),model);
    const result=transcriptContext(state(strand==='+'?'ATGGAAAACTTAA':'TTAAGAAAACCAT'),model);
    assert.equal(result.cds,'ATGGCTTAA');assert.equal(result.protein,'MA*');
    assert.equal(result.residues[1].bases.length,3);
    assert.deepEqual(result.residues[1].bases.map(base=>base.source),strand==='+'?[3,8,9]:[9,4,3]);
  }
});
test('contradictory/missing phase, hierarchy, strand and partial CDS cannot claim definitive translation',()=>{
  const badPhase=parse(example().replace('\t2\tID=cds','\t1\tID=cds')).transcriptModels[0];
  assert.equal(badPhase.status,'unresolved');assert.match(badPhase.diagnostics.join(' '),/phase/);
  assert.equal(transcriptContext(state('ATGGAAAACTTAA'),badPhase).status,'unresolved');
  const missing=parse(example().replace('\t2\tID=cds','\t.\tID=cds')).transcriptModels[0];assert.equal(missing.status,'unresolved');
  const partial=parse(example().replace('ID=t;Parent=g','ID=t;Parent=g;partial=true')).transcriptModels[0];assert.equal(partial.partial,true);
  assert.equal(transcriptContext(state('ATGGAAAACTTAA'),partial).status,'unresolved');
  const orphan=parse(row('CDS',1,3,'+',0,'Parent=absent')).transcriptModels[0];assert.equal(orphan.status,'unresolved');
});
test('GTF groups exon/CDS rows by transcript_id, preserves phase and separate stop metadata',()=>{
  const text=[row('exon',1,9,'+','.', 'gene_id "g"; transcript_id "t";'),row('CDS',1,6,'+',0,'gene_id "g"; transcript_id "t";'),row('stop_codon',7,9,'+',0,'gene_id "g"; transcript_id "t";')].join('\n');
  const model=parseImport(text,{format:'gtf',assembly:'custom'}).transcriptModels[0];
  assert.equal(model.status,'ready');assert.deepEqual(model.cdsSegments.map(({start,end,phase})=>({start,end,phase})),[{start:0,end:6,phase:0}]);
  assert.deepEqual(model.stopCodonSegments,[{start:6,end:9}]);assert.match(model.stopPolicy,/excludes/);
  assert.equal(transcriptContext(state('ATGGCTTAA'),model).protein,'MA');
  const changed=localConsequences({...state('ATGGCTTAA'),sequence:'ATGGCTCAA'},model);
  assert.equal(changed.changes[0].type,'stop-lost');assert.equal(changed.changes[0].source,'separately-annotated-GTF-stop');
  assert.equal(changed.current.protein,'MA');
});
test('preferred transcript does not erase other isoform consequences',()=>{
  const other=[row('mRNA',1,13,'+','.','ID=t2;Parent=g'),row('exon',1,3,'+','.','Parent=t2'),row('exon',11,13,'+','.','Parent=t2'),row('CDS',1,3,'+',0,'Parent=t2'),row('CDS',11,13,'+',0,'Parent=t2')].join('\n');
  const models=parse(example()+'\n'+other).transcriptModels;
  const edited={...state('ATGGAAAACTTAA'),sequence:'ATGGAAAAATTAA'};
  const result=runAutomaticAnalysis({state:edited,owner:'w',transcripts:models,transcript:models[1],settings:{}});
  assert.equal(result.isoforms.length,2);assert.equal(result.transcript.transcript.id,'t2');
  assert.equal(result.isoforms[0].consequences.changes[0].type,'amino-acid-changing');
  assert.equal(result.isoforms[1].consequences.changes.length,0);
});
test('shared GFF3 exons attach to each parent; encoded commas remain inside identities',()=>{
  const text=[row('mRNA',1,3,'+','.','ID=t%2C1'),row('mRNA',1,3,'+','.','ID=t2'),row('exon',1,3,'+','.','Parent=t%2C1,t2'),row('CDS',1,3,'+',0,'Parent=t%2C1,t2')].join('\n');
  const models=parse(text).transcriptModels;assert.deepEqual(models.map(model=>model.id),['t,1','t2']);assert.ok(models.every(model=>model.status==='ready'));
});

test('declared genetic code is used, while unknown and context-dependent codons stay unresolved',()=>{
  const text=code=>[row('mRNA',1,9,'+','.',`ID=t;transl_table=${code}`),row('exon',1,9,'+','.','Parent=t'),row('CDS',1,9,'+',0,'Parent=t')].join('\n');
  assert.equal(transcriptContext(state('ATGTGAAGA'),parse(text(2)).transcriptModels[0]).protein,'MW*');
  assert.equal(transcriptContext(state('GTGTGAAGA'),parse(text(2)).transcriptModels[0]).protein,'MW*');
  assert.equal(transcriptContext(state('ATGTGAAGA'),parse(text(999)).transcriptModels[0]).status,'unresolved');
  assert.equal(transcriptContext(state('ATGTGAAGA'),parse(text(27)).transcriptModels[0]).status,'partial');
});
