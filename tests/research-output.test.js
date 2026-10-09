import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nanoporeSceneWindow,suppliedResearchAnchor} from '../shared/research-output.js';
test('simulation publication uses custom identity and only observed mapping, never simulator truth',()=>{
 const result={synthetic_reference:{length:200000},sampling:{reads:{partial:true}},hypotheses:[{kind:'deletion',start:90000,end:95000}],reads:[{time:2,start:3,source:1,variant_allele:true,strand:1,bases:100,accepted:false,decision:{mapped_start:120000,posterior:[.4,.6]}}]};
 const scene=nanoporeSceneWindow(result,{id:'run1'},{readIndex:0});
 assert.equal(scene.genome,'custom');assert.equal(scene.chrom,'synthetic-run1');assert.equal(scene.sequence,'N'.repeat(100000));assert.equal(scene.focus.start0,120000);
 const record=scene.tracks[1].features[0];assert.equal(record.start,120000);assert.equal(record.details.source,undefined);assert.equal(record.details.variant_allele,undefined);assert.equal(record.details.decision.mapped_start,120000);assert.equal(scene.tracks[1].status,'partial');
 assert.equal(suppliedResearchAnchor({gene:'TP53'}),null);
});
test('simulation clips crossing geometry while retaining exact source interval',()=>{
 const result={synthetic_reference:{length:200000},hypotheses:[{kind:'deletion',start:40000,end:180000}],reads:[{time:2,strand:1,bases:90000,accepted:true,decision:{mapped_start:140000}}]};
 const scene=nanoporeSceneWindow(result,{id:'run2'});
 assert(scene.tracks.flatMap(track=>track.features).every(row=>row.start>=scene.start&&row.end<=scene.end));
 const hypothesis=scene.tracks[0].features[0];assert.deepEqual(hypothesis.details.sourceInterval,{start0:40000,end0:180000,contig:'synthetic-run2'});assert.equal(hypothesis.details.displayClipped,true);
});
