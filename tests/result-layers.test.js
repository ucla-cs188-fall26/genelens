import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {resultLayers} from '../shared/result-layers.js';
const state={genome:'custom',chrom:'construct',start:100,sequence:'AAAACCCCGGGGTTTT'};
async function record(module,result){return {result,manifest:finishAnalysisRun(await createAnalysisRun({module,input:{sequence:state.sequence},state,workspaceId:'test'}))};}
test('typed primer layer includes verified oriented sites and amplicon, never stale/example positions',async()=>{
  const run=await record('primer',{selected:[{id:'p0',start:0,end:16,forward:'AAAA',reverse:'AAAA'}]});
  const [layer]=resultLayers(run,state);
  assert.equal(layer.features.length,3);
  assert.deepEqual(layer.features.map(f=>[f.start,f.end,f.strand]),[[100,116,'.'],[100,104,'+'],[112,116,'-']]);
  assert.equal(resultLayers(run,{...state,sequence:'C'+state.sequence.slice(1)}).length,0);
  run.result.selected[0].reverse='CCCC';
  assert.equal(resultLayers(run,state).length,0);
});
test('motif result layers retain all valid records and bind the inspected run identity',async()=>{
  const hits=Array.from({length:500},()=>({start:0,end:4,strand:'+',sequence:'AAAA'}));
  const run=await record('motif',{pattern:'AAAA',hits});
  const [layer]=resultLayers(run,state);
  assert.equal(layer.features.length,500);
  assert.equal(layer.runId,run.manifest.id);
  assert.equal(resultLayers({...run,manifest:{...run.manifest,inputs:{sequence:'TTTT'}}},state).length,0);
});
