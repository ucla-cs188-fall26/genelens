import test from 'node:test';
import assert from 'node:assert/strict';
import {archiveTrackSource} from '../shared/archive-track-source.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {initialState} from '../shared/model.js';

const context={genome:'hg38',chrom:'chr11',start:100,end:196};
test('stored and displayed tracks retain separate source contexts through archive checksums and JSON roundtrip',async()=>{
  const stored={id:'stored',source:'UCSC',features:[]}, displayed={id:'displayed',source:'UCSC',features:[]};
  const state={...initialState(),...context,sequence:'ACGT'.repeat(24),reference:'ACGT'.repeat(24),tracks:[stored]};
  const evidence={genome:'hg19',chrom:'chr7',start:8000,end:9000,tracks:[displayed]};
  const work={id:'archive-owner',revision:0,initial:state,state,events:[]};
  const bundle=JSON.parse(JSON.stringify(await createProjectArchive(work,{evidence})));
  const [a,b]=bundle.archive.sections.sources.tracks;
  assert.deepEqual([a.origin,a.assembly,a.contig,a.interval],['stored-document','hg38','chr11',{start:100,end:196}]);
  assert.deepEqual([b.origin,b.assembly,b.contig,b.interval],['displayed-evidence','hg19','chr7',{start:8000,end:9000}]);
  assert.equal(a.intervalBasis,'owner-context-window-not-source-coverage');
  assert.match(a.resolver,/db=hg38/);assert.match(b.resolver,/db=hg19/);
  assert.deepEqual(bundle.archive.sections.evidence.storedTracks,[stored]);
  assert.deepEqual(bundle.archive.sections.evidence.displayedSnapshot,evidence);
  assert.equal(await verifyProjectArchive(bundle),true);
});
test('explicit track scope and identities win without borrowing an unrelated viewport interval',()=>{
  const scoped={id:'remote',source:'UCSC',assembly:'mm39',contig:'chrX',scope:{start:5,end:25},features:[]};
  const result=archiveTrackSource(scoped,context,'stored-document');
  assert.deepEqual([result.assembly,result.contig,result.interval],['mm39','chrX',scoped.scope]);
  assert.equal(result.intervalBasis,'declared-track-scope');assert.match(result.resolver,/db=mm39/);
  const other=archiveTrackSource({...scoped,scope:undefined},context,'stored-document');
  assert.equal(other.interval,null);assert.equal(other.intervalBasis,'unknown');
  const partial=archiveTrackSource({id:'partial',assembly:'mm39',features:[]},context,'stored-document');
  assert.equal(partial.contig,null);assert.equal(partial.interval,null);
});
test('mixed imports and missing contexts stay unknown, while original declarations remain intact',()=>{
  const features=[{anchor:{assembly:'hg19',contig:'chr1'}},{anchor:{assembly:'hg38',contig:'chr2'}}];
  const track={id:'mixed',source:'User import',features};
  const result=archiveTrackSource(track,context,'stored-document');
  assert.equal(result.assembly,null);assert.equal(result.contig,null);assert.equal(result.interval,null);
  assert.equal(result.identityStatus,'mixed-or-conflicting-record-identities');
  const declared=archiveTrackSource({...track,assembly:'hg38',contig:'chr11'},context,'stored-document');
  assert.equal(declared.assembly,'hg38');assert.equal(declared.contig,'chr11');assert.equal(declared.interval,null);
  const unknown=archiveTrackSource({id:'unknown',source:'UCSC',features:[]},null,'displayed-evidence');
  assert.equal(unknown.assembly,null);assert.equal(unknown.contig,null);assert.equal(unknown.interval,null);assert.equal(unknown.resolver,null);
  const single=archiveTrackSource({id:'single',features:[features[0]]},context,'stored-document');
  assert.equal(single.assembly,'hg19');assert.equal(single.contig,'chr1');assert.equal(single.interval,null);
  assert.deepEqual(track.features,features);
});

test('genome aliases, legacy singleton features and conflicting declared scopes are explicit',()=>{
  for(const track of [{genome:'hg19',chrom:'chr7'},{scope:{genome:'hg19',chrom:'chr7'}},{features:{genome:'hg19',chrom:'chr7',start:5,end:6}}]) {
    const result=archiveTrackSource(track,context,'stored-document');
    assert.equal(result.assembly,'hg19');assert.equal(result.contig,'chr7');
    if(!track.scope)assert.equal(result.interval,null);
  }
  const scope={genome:'hg19',contig:'chr7',start:5,end:6};
  const conflict=archiveTrackSource({assembly:'hg38',contig:'chr11',scope},context,'stored-document');
  assert.deepEqual(conflict.interval,scope);
  assert.equal(conflict.identityStatus,'mixed-or-conflicting-record-identities');
  assert.equal(conflict.intervalBasis,'declared-scope-with-unresolved-identity');
  for(const features of ['not-features',[null,42]]) {
    const result=archiveTrackSource({features},context,'stored-document');
    assert.equal(result.interval,null);assert.equal(result.identityStatus,'malformed-record-identities');
  }
  const contradictory=archiveTrackSource({features:[{anchor:{assembly:'hg38',contig:'chr11'},genome:'hg19',chrom:'chr7'}]},context,'stored-document');
  assert.equal(contradictory.assembly,null);assert.equal(contradictory.contig,null);
  assert.equal(contradictory.interval,null);assert.equal(contradictory.identityStatus,'mixed-or-conflicting-record-identities');
});
