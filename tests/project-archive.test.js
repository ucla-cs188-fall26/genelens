import test from 'node:test';
import assert from 'node:assert/strict';
import { createProjectArchive, verifyProjectArchive } from '../shared/project-archive.js';
import {archiveSupplement} from '../shared/archive-format.js';
import { initialState, applyAction, replay } from '../shared/model.js';
import { validateProjectBundle } from '../shared/import-format.js';

function example() {
  const initial = { ...initialState(), sequence:'ACNT', reference:'ACGT' };
  const event = { id:'recorded-run',type:'analysis',payload:{kind:'motif',manifest:{id:'run-1',scope:'sequence',source:{assembly:initial.genome,contig:initial.chrom,start0:initial.start,sequence:'ACNT'},inputs:{pattern:'AC'},output:{hits:[0]},status:'completed'},result:{hits:[0]}} };
  return { id:'project',revision:1,initial,events:[event],state:applyAction(initial,event),computationRuns:[{id:'remote',status:'unknown',input:{sequence:'ACNT'},output:null,jobId:'provider-123',provider:'AF3',statusUrl:'https://provider.example/jobs/provider-123'}] };
}
test('archive captures executed runs and all coverage distinctions before async hashing',async()=>{
  const work=example(),evidence={tracks:[{id:'missing',status:'unavailable',features:[]},{id:'partial',status:'partial',missingIntervals:[[2,4]],features:[{value:0,start:0,end:2}]}]};
  const pending=createProjectArchive(work,{evidence,draft:{sequence:'AAAA'}});
  work.state.analyses[0].manifest.inputs.pattern='edited'; evidence.tracks[1].features[0].value=99;
  const bundle=await pending,sections=bundle.archive.sections;
  assert.equal(sections.results.recorded[0].manifest.inputs.pattern,'AC');
  assert.equal(sections.evidence.displayedSnapshot.tracks[1].features[0].value,0);
  assert.equal(sections.evidence.displayedSnapshot.tracks[0].status,'unavailable');
  assert.deepEqual(sections.evidence.displayedSnapshot.tracks[1].missingIntervals,[[2,4]]);
  assert.equal(sections.sequences.unknownBaseCount,1);
  assert.equal(sections.applicability.draftApplied,false);
  assert.deepEqual(sections.differences.referenceToWorking.removed,'G');
  assert.equal(sections.externalArtifacts.references.find(ref=>ref.resolver==='https://provider.example/jobs/provider-123').content,'not-bundled');
  assert.equal(Object.isFrozen(bundle.workspace.state),true);
  assert.equal(await verifyProjectArchive(JSON.parse(JSON.stringify(bundle))),true);
});
test('archive rejects tampering and replays exact stored result without requests',async()=>{
  const bundle=await createProjectArchive(example());
  validateProjectBundle(bundle);
  assert.deepEqual(replay(bundle.workspace.initial,bundle.workspace.events),bundle.workspace.state);
  assert.equal(bundle.archive.replay.executeScientificRequests,false);
  const changed=structuredClone(bundle);changed.workspace.state.sequence='AAAA';
  await assert.rejects(verifyProjectArchive(changed),/checksum mismatch/);
  assert.equal(await verifyProjectArchive({workspace:example()}),true);
});
test('applicability distinguishes stale results and keeps unresolved provenance',async()=>{
  const work=example();work.state.sequence='AAAA';work.state.analyses.push({id:'legacy',result:{value:0}});
  const bundle=await createProjectArchive(work);
  assert.deepEqual(bundle.archive.sections.applicability.runs.map(run=>run.status),['stale','unknown']);
  assert.equal(archiveSupplement(bundle,'computationRuns')[0].status,'unknown');
});
