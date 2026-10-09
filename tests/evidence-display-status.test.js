import test from 'node:test';
import assert from 'node:assert/strict';
import {evidenceDisplayStatus,emptyEvidenceMessage} from '../shared/evidence-display-status.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {initialState} from '../shared/model.js';

test('missing status and incomplete coverage never display as a completed empty assay',()=>{
  for(const track of [{},{status:'unknown'},{status:'partial'},{status:'empty',truncated:true},{status:'ready',completeness:{complete:false}}]){
    assert.equal(emptyEvidenceMessage(track),'Coverage unresolved · no loaded records');
  }
  assert.equal(evidenceDisplayStatus({}),'unknown');
  assert.equal(evidenceDisplayStatus({status:'ready',truncated:true}),'ready · partial');
  assert.equal(emptyEvidenceMessage({status:'failed'}),'Unavailable');
  assert.equal(emptyEvidenceMessage({status:'empty',completeness:{complete:true}}),'No records in covered interval');
});
test('zero, missing, partial and unknown evidence survive coherent archive independently',async()=>{
  const tracks=[{id:'zero',status:'ready',features:[{start:0,end:1,value:0}]},{id:'missing',status:'failed',features:[],error:'Source unavailable'},{id:'partial',status:'partial',truncated:true,features:[{start:1,end:2,value:2}],completeness:{complete:false,missingIntervals:[{start:2,end:4}]}},{id:'unknown',features:[]}];
  const state={...initialState(),sequence:'ACGT',reference:'ACGT',tracks};
  const bundle=JSON.parse(JSON.stringify(await createProjectArchive({id:'w',revision:0,state,initial:state,events:[]})));
  assert.equal(await verifyProjectArchive(bundle),true);
  assert.deepEqual(bundle.archive.sections.evidence.storedTracks,tracks);
  assert.equal(bundle.archive.sections.sources.tracks.find(track=>track.id==='unknown').status,'unknown');
  assert.equal(bundle.archive.sections.evidence.storedTracks[0].features[0].value,0);
  assert.equal(bundle.archive.replay.executeScientificRequests,false);
});
