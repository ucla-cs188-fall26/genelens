import test from 'node:test';import assert from 'node:assert/strict';
import {automaticSource,localDependencyKey,runAutomaticAnalysis,bindLocalResult} from '../shared/automatic-analysis.js';
import {layerDependencyKey} from '../shared/local-layer-state.js';
import {localReferenceRequestIdentities} from '../shared/transcript-reference.js';
const input={owner:'w',domain:'reference',state:{genome:'hg38',chrom:'chr1',start:0,sequence:'GAATTC',reference:'GAATTC',sourceVersion:'release1'},settings:{motifs:true,collection:'restriction-v1'}};
test('version changes invalidate binding and paused freshness while same-DNA numerical cache can be reused',()=>{
  const cache=new Map(),before=runAutomaticAnalysis(input,cache),next={...input,state:{...input.state,sourceVersion:'release2'}};
  assert.notEqual(localDependencyKey(input),localDependencyKey(next));assert.notEqual(layerDependencyKey(input,'motifs'),layerDependencyKey(next,'motifs'));assert.equal(bindLocalResult({key:localDependencyKey(input),result:before},next),null);
  const paused=runAutomaticAnalysis({...next,settings:{...next.settings,layers:{motifs:{paused:true}}}},cache);assert.equal(paused.layerStates.motifs.status,'paused-stale');assert.equal(paused.frozenLayers.motifs.source.sourceVersion,'release1');assert.equal(paused.source.sourceVersion,'release2');
  const updated=runAutomaticAnalysis(next,cache);assert.equal(updated.source.sourceVersion,'release2');assert.equal(updated.motifs.hits,before.motifs.hits);assert.equal(before.source.sourceVersion,'release1');
});

test('pending reference halos and transcript completion cannot bind across source releases or scopes',()=>{
  const context={...input,models:[{id:'transcript',exons:[{start:0,end:12}]}]},before=localReferenceRequestIdentities(context);
  for(const state of [{...input.state,sourceVersion:'release2'},{...input.state,sourceVersion:undefined,sourceManifest:{release:'release2'}}]){
    const next=localReferenceRequestIdentities({...context,state});
    assert.notEqual(next.halo,before.halo);assert.notEqual(next.transcript,before.transcript);
  }
  const exonScope=localReferenceRequestIdentities({...context,fullExons:true});
  assert.equal(exonScope.halo,before.halo);assert.notEqual(exonScope.transcript,before.transcript);
  assert.deepEqual(localReferenceRequestIdentities({...context,state:{...input.state,view:{center:5},annotations:[{}],sourceManifest:{fetchedAt:'later'}}}),before);
  assert.notDeepEqual(localReferenceRequestIdentities({...context,owner:'other-workspace'}),before);
});
test('reference source preserves declared version aliases without making fetch time scientific identity',()=>{
  for(const reference of [{sourceVersion:'v1'},{sourceManifest:{version:'v1'}},{sourceManifest:{sourceVersion:'v1'}},{sourceManifest:{release:'v1'}}]){
    const selected=automaticSource({state:{},reference:{genome:'hg38',chrom:'chr1',start:0,end:6,sequence:'GAATTC',...reference},browsingReference:true});assert.equal(selected.state.sourceVersion,'v1');
  }
  const changed={...input,state:{...input.state,sourceManifest:{fetchedAt:'new',title:'annotation'},view:{center:10},annotations:[{}]}};assert.equal(localDependencyKey(changed),localDependencyKey(input));
  assert.equal(runAutomaticAnalysis({...input,state:{...input.state,sourceVersion:undefined}}).source.sourceVersion,null);
});
