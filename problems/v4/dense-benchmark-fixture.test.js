import test from 'node:test';
import assert from 'node:assert/strict';
import {DENSE_PROFILE,DENSE_LAYERS,denseFeatureAt,denseAnnotationAt,denseVisibleAnnotationIds,denseSustainedTargetAt,denseNetworkCondition,denseEvidencePage,denseSourceManifest} from './dense-benchmark-fixture.js';
import {projectIntervals,projectSignal} from '../../src/track-projection.js';
import {evidenceLanePage} from '../../shared/evidence-lane-pages.js';
import {evidenceTiles,mergeEvidenceTiles} from '../../shared/evidence-viewport.js';
import {projectViewportEvidence,selectViewportEvidence} from '../../src/evidence-projection-cache.js';

// Source integrity/projection tests, not browser responsiveness measurements.
test('declared original dense inventory is100k/3layers/1000 annotations without fake visible counts',()=>{
  assert.equal(DENSE_PROFILE.sequenceLength,100000);assert.equal(DENSE_PROFILE.sourceFeatures,100000);
  assert.equal(DENSE_LAYERS.reduce((sum,layer)=>sum+layer.count,0),100000);assert.equal(DENSE_PROFILE.projectAnnotations,1000);
  assert.equal(denseVisibleAnnotationIds(DENSE_PROFILE.baseView).length,2);
  assert.ok(denseVisibleAnnotationIds(DENSE_PROFILE.baseView).length<=50);
  assert.equal(denseVisibleAnnotationIds(DENSE_PROFILE.locusView).length,1000); // No fabricated universal50 cap.
  assert.equal(denseAnnotationAt(999).id,'dense-v1:annotation:000999');
});
test('same-coordinate simulated records retain distinct exact source identities',()=>{
  const first=denseFeatureAt(0),other=denseFeatureAt(3);
  assert.equal(first.start,other.start);assert.equal(first.sourceTrack,other.sourceTrack);assert.notEqual(first.id,other.id);
  assert.equal(denseFeatureAt(99999).end<=100000,true);assert.equal(denseFeatureAt(113).value,null);
  for(const value of [-1,true,100000])assert.throws(()=>denseFeatureAt(value));
});
test('tiny aggregation fixture uses actual production projection and retains source provenance',()=>{
  const records=Array.from({length:12},(_,index)=>denseFeatureAt(index*3));
  const intervals=projectIntervals(records,0,100,4),signals=projectSignal(records,0,100,4);
  assert.ok(intervals.length<=4);assert.ok(signals.length>=1);
  for(const row of [...intervals,...signals]){
    assert.ok(row.details.aggregation.originalFeatures.length>=1);
    assert.ok(row.details.aggregation.originalFeatures.every(feature=>records.includes(feature)));
  }
  assert.equal(evidenceLanePage(DENSE_LAYERS).visible.length,3);
});
test('sustained plan remains exactly ten minutes with pan+zoom, not80cycles of96bp',()=>{
  assert.equal(DENSE_PROFILE.sustainedMilliseconds,600000);assert.equal(DENSE_PROFILE.sustainedSteps,600);
  const first=denseSustainedTargetAt(0),last=denseSustainedTargetAt(599);
  assert.equal(first.nominalAtMilliseconds,0);assert.equal(last.nominalAtMilliseconds,599000);
  assert.equal(last.panAndZoom,true);assert.throws(()=>denseSustainedTargetAt(600));
});
test('network demo profiles preserve50Mbps/40ms and separate2s warm/4s cold',()=>{
  assert.equal(denseNetworkCondition('warm').downloadThroughput,6250000);
  assert.equal(denseNetworkCondition('cold').latency,40);
  assert.equal(denseNetworkCondition('warm').targetMilliseconds,2000);
  assert.equal(denseNetworkCondition('cold').targetMilliseconds,4000);
  assert.throws(()=>denseNetworkCondition('unspecified'));
});

test('simulated tile payload includes left overlaps and matches every original row at tile boundaries',()=>{
  for(const layerIndex of [0,1,2])for(const [start,end] of [[0,1],[4,5],[1024,2048],[99999,100000]]){
    const expected=[];
    for(let index=layerIndex;index<100000;index+=3){const row=denseFeatureAt(index);if(row.end>start&&row.start<end)expected.push(row.id);}
    const page=denseEvidencePage(layerIndex,{start,end});
    assert.deepEqual(page.features.map(row=>row.id),expected);
    assert.equal(page.sourceInventoryCount,DENSE_LAYERS[layerIndex].count);
    assert.match(page.classification,/SIMULATED/);
  }
  for(const tile of [{start:-1,end:1},{start:1,end:1},{start:0,end:100001},{start:.5,end:1}])assert.throws(()=>denseEvidencePage(0,tile));
  assert.throws(()=>denseEvidencePage(3,{start:0,end:1}));
});

test('full100k simulated source survives actual tile merge, projection, overflow and exact selection',()=>{
  const tiles=evidenceTiles(50000,100000,100000);
  const tracks=DENSE_LAYERS.map((layer,index)=>mergeEvidenceTiles(layer,tiles,tiles.map(tile=>denseEvidencePage(index,tile)),{start:0,end:100000}));
  assert.equal(tracks.reduce((sum,track)=>sum+track.features.length,0),100000);
  assert.equal(new Set(tracks.flatMap(track=>track.features.map(row=>row.id))).size,100000);
  for(const [index,track] of tracks.entries()){
    assert.equal(track.features.length,DENSE_LAYERS[index].count);
    assert.equal(track.completeness.complete,true);assert.equal(track.versionStatus,'consistent');
  }
  const projections=projectViewportEvidence({tracks,min:0,max:100000,limit:140});
  for(const projection of projections){
    const represented=new Set(projection.projected.flatMap(row=>(row.details?.aggregation?.originalFeatures||[row]).map(original=>original.id)));
    assert.equal(represented.size,projection.visible.length);
    assert.ok(projection.visible.every(original=>represented.has(original.id)));
  }
  const selected=tracks[2].features.at(-1);
  const display=selectViewportEvidence(projections,selected,140,{fullOverflow:true});
  assert.equal(display[2].features[0],selected);
  assert.ok(display.every(track=>track.features.length<=140));
  assert.ok(display.some(track=>track.overflow.length>0&&track.truncated));
  assert.equal(display.reduce((sum,track)=>sum+track.visibleCount,0),100000);
});

test('fixed simulated source hashes pin all original rows, annotations and sequence',()=>{
  const manifest=denseSourceManifest();
  assert.equal(manifest.sourceRecords,100000);
  assert.equal(manifest.sourceSha256,'cb7448815df997f9a06e21be3ef769ed4cd510aa8f5062d4b9776d83ce5c61b2');
  assert.deepEqual(manifest.layers.map(layer=>layer.sourceSha256),[
    'aa3d58cce603e68027eb449d8bb3031b66435fd7b45f2226f043ff737254c049',
    'b3198c2f329f853741d7be1e3b68199c5b4e47540351e3d5ca861673f5f529f8',
    'f018a25bfaae9a1bd09dd6f4dfd2c56943c5f7ea12253f2f0a4691aabdb191c3']);
  assert.equal(manifest.annotationSha256,'4140896db7fc17e127397fba3abccda1928328d5339c967f2e7b53fdc01ad442');
  assert.equal(manifest.sequenceSha256,'0db487d2a8aaab361e57960c2cc612bd84b7288167c3314331ba2f29585db0ff');
});
