import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeEvidence} from '../shared/evidence.js';
import {mergeEvidenceTiles,summarizeEvidence} from '../shared/evidence-viewport.js';
import {evidenceOverlaps,evidenceCoordinateLabel} from '../shared/evidence-boundary.js';
import {visibleEvidenceFragments} from '../src/scene-targets.js';
import {projectIntervals} from '../src/track-projection.js';
import {projectViewportEvidence} from '../src/evidence-projection-cache.js';
const context={assembly:'custom',chrom:'SIMULATED',track:'SIMULATED-boundaries',family:'interval',format:'bed',sourceVersion:'synthetic-v1'};
const point=(position,id)=>normalizeEvidence({chrom:'SIMULATED',chromStart:position,chromEnd:position,name:id},context);
function merge(features,viewport){return mergeEvidenceTiles({type:'bed',compatibility:{renderer:'interval'}},[{start:0,end:1000}],[{status:'ready',features,sourceVersion:'synthetic-v1',versionStatus:'consistent',completeness:{complete:true}}],viewport);}
test('normalized boundary at the viewport left edge remains an observed event rather than evaluated absence',()=>{
 const left=point(10,'left-edge'),before=structuredClone(left);assert.equal(left.anchor.kind,'boundary');
 const result=merge([left],{start:10,end:20});
 assert.deepEqual(result.features.map(feature=>feature.id),[left.id]);
 assert.equal(result.status,'complete');assert.equal(result.completeness.returned,1);
 assert.equal(result.summary.bins.reduce((sum,bin)=>sum+bin.recordCount,0),1);
 assert.equal(result.summary.bins.reduce((sum,bin)=>sum+bin.coveredBases,0),0,'an event has no fabricated interval coverage');
 assert.deepEqual(left,before);
});
test('141 observed interior boundaries retain event density without inventing covered bases',()=>{
 const features=Array.from({length:141},(_,index)=>point(10+index,'event-'+index)),before=structuredClone(features),result=merge(features,{start:0,end:1000});
 assert.equal(result.features.length,141);assert.equal(result.completeness.complete,true);
 assert.equal(result.summary.bins.reduce((sum,bin)=>sum+bin.recordCount,0),141,'density must not report zero for all retained events');
 assert.equal(result.summary.bins.reduce((sum,bin)=>sum+bin.coveredBases,0),0);
 assert.deepEqual(features,before);
});
test('ordinary interval union coverage and missing signal remain distinct and unchanged',()=>{
 const features=[{id:'one',start:10,end:16,value:null},{id:'two',start:14,end:18,value:0}],before=structuredClone(features),summary=summarizeEvidence(features,10,20,'interval',1);
 assert.equal(summary.bins.length,1);assert.equal(summary.bins[0].recordCount,2);assert.equal(summary.bins[0].coveredBases,8);assert.equal(summary.bins[0].unobservedBases,2);assert.equal(summary.bins[0].missingCount,1);
 assert.equal(summary.bins[0].minimum,0);assert.equal(summary.bins[0].maximum,0);assert.deepEqual(features,before);
});

test('point viewport preserves existing spanning-interval inspection but assigns no boundary bin membership',()=>{
 const interval={start:10,end:18};assert.equal(evidenceOverlaps(interval,14,14),true);
 assert.deepEqual(visibleEvidenceFragments([interval,point(14,'point')],14,14),[interval]);
 assert.equal(evidenceOverlaps(point(14,'point'),14,14),false);
});
test('right edge is half-open unless it is the explicitly known final source boundary',()=>{
 const features=[point(10,'left'),point(19,'interior'),point(20,'terminal'),point(21,'beyond')],unknown=merge(features,{start:10,end:20}),known=merge(features,{start:10,end:20,sourceEnd:20});
 assert.deepEqual(unknown.features.map(feature=>feature.start),[10,19]);assert.deepEqual(known.features.map(feature=>feature.start),[10,19,20]);
 for(const sourceEnd of [undefined,NaN,-1,21,20.5])assert.equal(evidenceOverlaps(features[2],10,20,sourceEnd),false);
 assert.equal(evidenceOverlaps(features[3],10,30,20),false,'known source extent does not admit out-of-source events');
 assert.equal(evidenceOverlaps({start:20,end:21},10,20,20),false,'terminal event exception never changes interval overlap');
 assert.equal(known.summary.bins.reduce((sum,bin)=>sum+bin.boundaryCount,0),3);assert.equal(known.summary.bins.at(-1).boundaryCount,2);
 assert.match(evidenceCoordinateLabel(features[2],20),/after base 20.*terminal boundary 20/);assert.match(evidenceCoordinateLabel(features[0]),/inter-base boundary 10/);assert.doesNotMatch(evidenceCoordinateLabel(features[0]),/11–10/);
});
test('points at unequal-width internal bin edges belong once to the right bin with no signal weight',()=>{
 const summary=summarizeEvidence([point(0,'start'),point(3,'edge3'),point(6,'edge6'),{...point(10,'end'),value:0}],0,10,'signal',3,{sourceEnd:10});
 assert.deepEqual(summary.bins.map(bin=>bin.boundaryCount),[1,1,2]);assert.deepEqual(summary.bins.map(bin=>bin.intervalCount),[0,0,0]);assert.deepEqual(summary.bins.map(bin=>bin.coveredBases),[0,0,0]);assert.deepEqual(summary.bins.map(bin=>bin.value),[null,null,null]);assert.equal(summary.bins[2].minimum,0);
});
test('actual 3D viewport projection and dense 2D/3D summaries retain every original zero-width event',()=>{
 const features=Array.from({length:141},(_,index)=>point(index+10,'event-'+index)),before=structuredClone(features),track={id:'points',kind:'custom',type:'bed',features,viewportCoverage:{sourceEnd:1000}};
 const projected=projectViewportEvidence({tracks:[track],min:10,max:1000,limit:140})[0];assert.equal(projected.visible.length,141);assert.ok(projected.projected.length>0);
 const summaries=projectIntervals(projected.visible,10,1000,140,{sourceEnd:1000});
 assert.equal(summaries.reduce((sum,bin)=>sum+bin.details.aggregation.boundaryCount,0),141);
 assert.equal(summaries.reduce((sum,bin)=>sum+bin.details.aggregation.coveredBases,0),0);
 const members=summaries.flatMap(bin=>bin.details.aggregation.originalFeatures);assert.equal(new Set(members.map(item=>item.id)).size,141);assert.ok(members.every(item=>item.start===item.end&&item.anchor.kind==='boundary'));
 assert.equal(visibleEvidenceFragments([point(10,'left')],10,20).length,1);
 assert.deepEqual(features,before);
});
