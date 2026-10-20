import test from 'node:test';
import assert from 'node:assert/strict';
import {toolRunEmptyState} from '../shared/tool-run-empty-state.js';

test('retained-run guidance does not replace busy, first-run, pending or already-open result states',()=>{
 for(const value of [{},{run:{status:'running'}},{run:{status:'queued'}},{run:{status:'completed'},busy:true},{run:{status:'completed'},result:{status:'completed'}}])assert.equal(toolRunEmptyState(value),null);
});
test('completed guidance distinguishes known snapshot from unknown availability without assuming payload recovery',()=>{
 for(const output of [undefined,null]){
  const run=Object.freeze({status:'completed',output}),before=JSON.stringify(run),guide=toolRunEmptyState({run});assert.match(guide.title,/no result open/);assert.match(guide.description,/availability is not known/);assert.match(guide.description,/completed status alone does not establish/);assert.match(guide.description,/Durable computation history/);assert.match(guide.description,/Inspect recorded output/);assert.match(guide.description,/does not validate current DNA or parameters/);assert.equal(JSON.stringify(run),before);
 }
 const guide=toolRunEmptyState({run:{status:'completed',output:{recorded:true}}});assert.match(guide.description,/includes an output snapshot/);assert.doesNotMatch(guide.description,/automatically restored|current result is ready/);
});
test('failed, cancelled and unknown guidance preserve distinct lifecycle and exact existing recovery commands',()=>{
 for(const status of ['failed','cancelled']){const guide=toolRunEmptyState({run:{status,error:'Original retained error'}});assert.match(guide.title,new RegExp(status));assert.match(guide.description,/Inspect recorded status/);assert.match(guide.description,/No output has been restored/);assert.match(guide.description,/new run is separate/);assert.doesNotMatch(guide.description,/Inspect recorded output|safely discarded|refunded/);}
 const guide=toolRunEmptyState({run:{status:'unknown'}});for(const phrase of ['not proven failed or cancelled','Durable computation history','Resume monitoring','Refresh recorded status','same identity','Do not submit a replacement'])assert.ok(guide.description.includes(phrase));assert.doesNotMatch(guide.description,/Inspect recorded output|Inspect recorded status/);
});
test('historical and unattached panels never direct users to an excluded or nonexistent live ledger',()=>{
 for(const status of ['completed','failed','cancelled','unknown']){
  const historical=toolRunEmptyState({run:{status},readOnly:true});assert.match(historical.title,/Historical run/);assert.match(historical.description,/only records saved at this revision/);assert.doesNotMatch(historical.description,/Durable computation history|Inspect recorded|Resume monitoring|Refresh recorded status/);
  const unattached=toolRunEmptyState({run:{status},hasHistory:false});assert.match(unattached.description,/no attached workspace computation history/);assert.doesNotMatch(unattached.description,/Open Durable|Inspect recorded|Resume monitoring|Refresh recorded status/);
 }
});
