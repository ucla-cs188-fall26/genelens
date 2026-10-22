import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeEvidence} from '../shared/evidence.js';
import {mergeEvidenceTiles,summarizeEvidence} from '../shared/evidence-viewport.js';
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
