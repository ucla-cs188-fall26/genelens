import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evidenceTiles,mergeEvidenceTiles,summarizeEvidence} from '../shared/evidence-viewport.js';
import {resolveEvidencePreset} from '../shared/evidence-presets.js';
import {evidenceCoverageLabel} from '../shared/evidence.js';
test('retrying and cancelled evidence never read as biological absence',()=>{
 assert.match(evidenceCoverageLabel({status:'retrying',features:[]}),/Retrying/);
 assert.match(evidenceCoverageLabel({status:'cancelled',features:[]}),/cancelled/);
});

test('explicit zero-row partial viewport remains incomplete, not a failed or empty query',()=>{
 const page={status:'partial',sourceVersion:'v1',features:[],completeness:{complete:false},retrievals:[{start:0,end:10}]};
 const before=structuredClone(page);
 const result=mergeEvidenceTiles({id:'x'},[{start:0,end:10}],[page],{start:0,end:10});
 assert.equal(result.status,'partial');assert.deepEqual(result.features,[]);
 assert.equal(result.completeness.complete,false);assert.equal(result.completeness.countsAreLowerBounds,true);
 assert.equal(result.viewportCoverage.partial,true);assert.equal(result.error,null);
 assert.match(evidenceCoverageLabel(result),/Partial coverage/);
 assert.deepEqual(page,before);
});

test('zero-row partial preserves ordinary retry, loading, failure, empty and margin distinctions',()=>{
 const tiles=[{start:0,end:10},{start:10,end:20}],view={start:0,end:10};
 const page=status=>({status,sourceVersion:'v1',features:[],...(status==='partial'?{completeness:{complete:false}}:{})});
 for(const [status,expected] of [['complete','empty'],['empty','empty'],['loading','loading'],['retrying','retrying'],['failed','failed'],['unsupported','unavailable']]){
  assert.equal(mergeEvidenceTiles({id:'x'},tiles,[page(status),page('partial')],view).status,expected);
 }
 const mixed=mergeEvidenceTiles({id:'x'},tiles,[page('partial'),page('failed')],{start:0,end:20});
 assert.equal(mixed.status,'partial');assert.equal(mixed.completeness.complete,false);
 const conflict=mergeEvidenceTiles({id:'x'},tiles,[page('partial'),{...page('complete'),sourceVersion:'v2'}],{start:0,end:20});
 assert.equal(conflict.versionStatus,'conflicting');assert.equal(conflict.completeness.complete,false);assert.equal(conflict.completeness.countsAreLowerBounds,false);
});
test('wide evidence covers entire chromosome viewport with bounded stable tiles',()=>{
 for(const span of [72,5000,1000000,250000000]){
  const tiles=evidenceTiles(span/2,span,250000000);
  assert.ok(tiles.length<=6);assert.equal(tiles[0].start,0);assert.ok(tiles.at(-1).end>=Math.min(span,250000000));
  tiles.slice(1).forEach((tile,i)=>assert.equal(tile.start,tiles[i].end));
 }
});
test('partial tile recovery retains successful evidence and distinct source IDs',()=>{
 const tiles=[{start:0,end:10},{start:10,end:20}],a={id:'A',start:1,end:12,value:0},b={...a,id:'B'};
 const result=mergeEvidenceTiles({id:'x'},tiles,[{status:'complete',features:[a,b]},{status:'failed',features:[a],error:'offline'}],{start:0,end:20});
 assert.equal(result.status,'partial');assert.equal(result.features.length,2);assert.equal(result.completeness.complete,false);assert.equal(result.completeness.tiles[1].error,'offline');
});

test('automatic retry stays visible with retained rows and incomplete coverage, not for unrelated margin',()=>{
 const tiles=[{start:0,end:10},{start:10,end:20}],row={id:'retained',start:1,end:2,value:0};
 const pages=[{status:'complete',sourceVersion:'v1',features:[row]},{status:'retrying',sourceVersion:'v1',features:[]}];
 const result=mergeEvidenceTiles({id:'x'},tiles,pages,{start:0,end:20});
 assert.equal(result.status,'retrying');assert.deepEqual(result.features,[row]);assert.equal(result.completeness.complete,false);assert.equal(result.completeness.countsAreLowerBounds,true);assert.equal(result.viewportCoverage.partial,true);
 assert.equal(mergeEvidenceTiles({id:'x'},tiles,pages,{start:0,end:10}).status,'complete');
});
test('summaries preserve legitimate zero, negatives, gaps and observed coverage unions',()=>{
 const summary=summarizeEvidence([{start:0,end:2,value:0},{start:2,end:4,value:-2},{start:2,end:4,value:null}],0,10,'signal',2);
 assert.equal(summary.bins[0].value,-1);assert.equal(summary.bins[0].coveredBases,4);assert.equal(summary.bins[0].missingCount,1);
 assert.equal(summary.bins[1].value,null);assert.equal(summary.bins[1].coveredBases,0);
});
test('failed prefetch margin does not make complete visible viewport partial',()=>{
 const result=mergeEvidenceTiles({id:'x'},[{start:0,end:10},{start:10,end:20}],[{status:'complete',features:[{id:'a',start:1,end:2,value:0}]},{status:'failed',features:[],error:'margin offline'}],{start:0,end:10});
 assert.equal(result.status,'complete');assert.equal(result.completeness.complete,true);assert.equal(result.summary.bins.at(-1).end,10);
});
test('mixed source versions cannot be labeled a coherent complete viewport',()=>{
 const result=mergeEvidenceTiles({id:'x'},[{start:0,end:10},{start:10,end:20}],[{status:'complete',sourceVersion:'v1',features:[]},{status:'complete',sourceVersion:'v2',features:[]}],{start:0,end:20});
 assert.equal(result.completeness.complete,false);assert.match(result.completeness.limitation,/versions differ/);
});

test('a summary version list cannot hide declared or explicitly conflicting page identity',()=>{
 const merge=page=>mergeEvidenceTiles({id:'x'},[{start:0,end:10}],[{status:'complete',features:[],...page}],{start:0,end:10});
 assert.equal(merge({sourceVersion:'v1',sourceVersions:[]}).sourceVersion,'v1');
 for(const page of [{sourceVersion:'v1',sourceVersions:['v2']},{sourceVersion:'v1',sourceVersions:['v1'],versionStatus:'conflicting'}]){
  const result=merge(page);assert.equal(result.versionStatus,'conflicting');assert.equal(result.completeness.complete,false);assert.equal(result.sourceVersion,'not supplied');assert.equal(result.completeness.countsAreLowerBounds,false);
 }
});
test('task presets require explicit sample and measured metadata; pins survive unavailable context',()=>{
 const catalog=[{id:'pin'},{id:'heartMethylation',sample:'heart',compatibility:{state:'available'}},{id:'assay',sample:'heart',measurementFamily:'methylation',measurementRole:'measured',compatibility:{state:'available'}}];
 assert.equal(resolveEvidencePreset(catalog,{preset:'methylation',pinned:['pin']}).status,'unresolved');
 assert.deepEqual(resolveEvidencePreset(catalog,{preset:'methylation',sample:'heart',pinned:['pin']}).tracks.map(t=>t.id),['assay','pin']);
});
