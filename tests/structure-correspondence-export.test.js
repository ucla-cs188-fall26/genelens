import test from 'node:test';
import assert from 'node:assert/strict';
import {structureCorrespondenceExport} from '../shared/structure-correspondence-export.js';
import {structureResidueMapping} from '../shared/protein-context.js';
import {parseGappedProteinHsps} from '../shared/protein-alignment.js';

function context(chrom,start,transcriptId,revision) {
  return {status:'ready',origin:{genome:'hg38',chrom,start,transcriptId,revision},revision,
    transcript:{id:transcriptId,version:'1',strand:'+',geneticCode:1,cdsSegments:[{start,end:start+9,phase:0}]},
    cds:'ATGAAATAA',protein:'MK*',incompleteCodon:0,
    residues:[...'MK*'].map((aminoAcid,i)=>({index:i+1,aminoAcid,codon:['ATG','AAA','TAA'][i],bases:[0,1,2].map(j=>({working:i*3+j,source:start+i*3+j,identity:`${revision}:${i*3+j}`}))}))};
}
const record={entryId:'AF-P12345-F1',uniprotAccession:'P12345',uniprotSequence:'MK',uniprotStart:1,uniprotEnd:2};

test('same protein at another locus exports current query provenance separately from retrieved origin',()=>{
  const a=context('chr1',100,'transcript-A','revision-A'),b=context('chr7',8000,'transcript-B','revision-B');
  const evidence={origin:{...a.origin,workspaceId:'owner'},content:'parsed-coordinate-map-bundled'};
  const coordinateMap={chains:[{missingLabelSeqIds:[2]}],provenance:{sha256:'a'.repeat(64)}};
  const mapping=structureResidueMapping(record,b),input={record,coordinateMap,mapping,evidence,context:b,workspaceId:'owner-B'};
  const before=structuredClone(input),output=structureCorrespondenceExport(input);
  assert.equal(output.mapping.status,'exact-sequence');
  assert.deepEqual(output.queryContext,b);assert.deepEqual(output.evidence.origin,evidence.origin);
  assert.equal(output.queryContext.origin.chrom,'chr7');assert.equal(output.evidence.origin.chrom,'chr1');
  assert.equal(output.queryWorkspaceId,'owner-B');assert.equal(output.evidence.origin.workspaceId,'owner');
  assert.equal(output.mapping.mapped[0].bases[0].source,8000);
  assert.deepEqual(output.coordinateMap.chains[0].missingLabelSeqIds,[2]);
  assert.deepEqual(JSON.parse(JSON.stringify(output)),output);
  output.queryContext.transcript.cdsSegments[0].phase=2;output.mapping.mapped[0].bases[0].source=0;output.evidence.origin.chrom='changed';
  assert.deepEqual(input,before);
});

test('missing context and reference-only results do not borrow retrieved origin',()=>{
  const evidence={origin:{genome:'hg38',chrom:'chr1',revision:'old'}};
  const mapping=structureResidueMapping(record,null);
  const output=structureCorrespondenceExport({record,mapping,evidence});
  assert.equal(output.queryContext,null);assert.equal(output.queryIdentityStatus,'unavailable');
  assert.equal(output.queryWorkspaceId,null);
  assert.equal(output.mapping.status,'reference-only');assert.deepEqual(output.mapping.mapped,[]);
  assert.equal(output.coordinateMap,null);
  assert.match(output.coordinateConventions.working,/Zero-based/);assert.match(output.coordinateConventions.source,/null means/);
  assert.match(output.coordinateConventions.residueIndex,/One-based/);
  const unresolved=structureCorrespondenceExport({record,mapping,context:{status:'unresolved',reason:'No origin'}});
  assert.equal(unresolved.queryIdentityStatus,'unavailable');assert.equal(unresolved.queryContext.origin,undefined);
});

test('explicit alignment, inserted bases and complete CDS interpretation survive export unchanged',()=>{
  const query=context('chr7',8000,'transcript-B','revision-B');query.residues[1].bases[0].source=null;
  const target={...record,uniprotSequence:'AMK',uniprotEnd:3};
  const alignment={jobId:'blast-1',accession:'P12345',querySequence:'MK',hsp:parseGappedProteinHsps('Score = 20 bits\nQuery 1 MK 2\nSbjct 2 MK 3')[0]};
  const mapping=structureResidueMapping(target,query,{alignment});
  const output=structureCorrespondenceExport({record:target,context:query,mapping});
  assert.equal(output.mapping.status,'related-via-explicit-alignment');
  assert.deepEqual(output.mapping.mapped.map(row=>row.targetIndex),[2,3]);
  assert.equal(output.mapping.provenance.jobId,'blast-1');
  assert.equal(output.mapping.mapped[1].bases[0].source,null);
  assert.equal(output.queryContext.transcript.geneticCode,1);assert.equal(output.queryContext.cds,'ATGAAATAA');
  assert.equal(output.queryContext.residues[2].aminoAcid,'*');
});
