import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState, applyAction} from '../shared/model.js';
import {browsingState} from '../shared/browsing.js';
import {projectExportState,projectFastaExport} from '../shared/project-fasta.js';
import {exportAnnotationBed} from '../shared/annotation-export.js';
import {exportVariantVcf} from '../shared/variant-export.js';

function fixture() {
  const initial = applyAction(initialState(), {type:'load',payload:{genome:'hg38',chrom:'chrFixture',start:100,sequence:'ACGT'.repeat(24),source:'Synthetic test fixture',tracks:[]}});
  const events = [
    {id:'edit-1',type:'edit',payload:{start:0,end:1,sequence:'T'}},
    {id:'browse-1',type:'browse',payload:{genome:'hg38',chrom:'chrOther',start:8000,end:9000,view:{center:8500,span:1000}}},
    {id:'edit-2',type:'edit',payload:{start:1,end:2,sequence:'A'}},
  ];
  return {id:'construct-a',initial,events,state:events.reduce(applyAction,initial)};
}
const dna = fasta => fasta.split('\n').slice(1).join('');

test('project FASTA remains the acknowledged construct while browsing another reference locus', () => {
  const work=fixture(), before=structuredClone(work);
  assert.equal(browsingState(work.state).sequence,'');
  assert.equal(dna(projectFastaExport(work)), 'TAGT'+'ACGT'.repeat(23));
  // Local editor/viewport values are not export inputs, even if carried as metadata.
  assert.equal(dna(projectFastaExport({...work,localDraft:{sequence:'NNNN'},viewedState:{sequence:'GGGG'}})),work.state.sequence);
  assert.deepEqual(work,before);
});

test('history export uses exact event count including initial zero, never latest DNA or browsing projection', () => {
  const work=fixture();
  assert.equal(dna(projectFastaExport(work,0)), 'ACGT'.repeat(24));
  assert.equal(dna(projectFastaExport(work,1)), 'TCGT'+'ACGT'.repeat(23));
  assert.equal(dna(projectFastaExport(work,2)), 'TCGT'+'ACGT'.repeat(23));
  assert.equal(dna(projectFastaExport(work,3)),work.state.sequence);
  assert.match(projectFastaExport(work,2),/^>project-construct-a history-2\n/);
  for(const count of [-1,4,1.5,'1',NaN]) assert.throws(()=>projectFastaExport(work,count),/historical/);
});

test('workspace ownership is explicit and a genuinely empty construct remains exportable', () => {
  const work=fixture();
  assert.equal(projectFastaExport({...work,id:'construct-b',state:{...work.state,sequence:'GATTACA'}}),'>project-construct-b\nGATTACA\n');
  assert.equal(projectFastaExport({...work,state:{...work.state,sequence:''}}),'>project-construct-a\n\n');
  assert.throws(()=>projectFastaExport(null),/construct/);
  assert.throws(()=>projectFastaExport({...work,state:{}}),/recorded sequence/);
});

test('document BED retains project intervals and independent reference anchors while browsing away', () => {
  const work=fixture();
  const project={id:'project-note',type:'annotation',payload:{start:2,end:6,label:'Project interval'}};
  const reference={id:'reference-note',type:'annotation',payload:{start:700,end:710,label:'Other assembly interval',anchor:{domain:'reference',kind:'interval',assembly:'hg19',contig:'chr7',start:700,end:710,strand:'-'}}};
  work.events.push(project,reference);
  work.state=applyAction(applyAction(work.state,project),reference);
  const before=structuredClone(work);
  assert.equal(browsingState(work.state).annotations.length,1);
  const bed=exportAnnotationBed(projectExportState(work),work.id);
  assert.match(bed,/chrFixture\t102\t106\tProject interval\t0\t\+/);
  assert.match(bed,/# referenceAssembly=hg19\nchr7\t700\t710\tOther assembly interval\t0\t-/);
  assert.doesNotMatch(exportAnnotationBed(projectExportState(work,0),work.id),/Project interval|Other assembly interval/);
  const earlier=exportAnnotationBed(projectExportState(work,4),work.id);
  assert.match(earlier,/Project interval/);
  assert.doesNotMatch(earlier,/Other assembly interval/);
  assert.deepEqual(work,before);
});

test('document VCF exports saved and historical alleles independently of viewport and still rejects invalid mappings', () => {
  const work=fixture();
  assert.throws(()=>exportVariantVcf(browsingState(work.state)),/reference|unambiguous/);
  assert.match(exportVariantVcf(projectExportState(work)),/chrFixture\t101\t\.\tAC\tTA\t/);
  assert.match(exportVariantVcf(projectExportState(work,1)),/chrFixture\t101\t\.\tA\tT\t/);
  assert.equal(exportVariantVcf(projectExportState(work,0)).split('\n').filter(line=>line&&!line.startsWith('#')).length,0);
  const invalid=structuredClone(work);
  invalid.state.sequenceRevision.segments[0].orientation='-';
  assert.throws(()=>exportVariantVcf(projectExportState(invalid)),/Rearranged/);
  assert.throws(()=>projectExportState(work,999),/historical/);
});
