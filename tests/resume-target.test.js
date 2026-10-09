import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction,replay,mapSelectionAfterEdit} from '../shared/model.js';
import {recoverResumeTarget} from '../shared/session-resume.js';

const initial=applyAction(initialState(),{id:'load-a',type:'load',payload:{genome:'hg38',chrom:'chr1',start:100,sequence:'ACGTACGTACGT',tracks:[]}});
const saved={revision:0,sequenceRevision:'load-a',genome:'hg38',chrom:'chr1',start:100,range:{start:4,end:8},selected:{kind:'Gene',name:'Prior feature',start:104,end:108},view:{center:106.5,span:12}};
function workspace(actions=[]){const events=actions.map((event,i)=>({...event,revision:i+1}));return {initial,state:replay(initial,events),events,revision:events.length};}
test('resume maps stable project identities and focal base across insertion and preserves prior metadata',()=>{
  const work=workspace([{id:'insert',type:'edit',payload:{start:1,end:1,sequence:'AAA'}}]);
  const before=structuredClone(work),result=recoverResumeTarget(saved,work);
  assert.equal(result.status,'resolved');assert.deepEqual(result.range,{start:7,end:11});
  assert.equal(result.selected.start,107);assert.equal(result.selected.end,111);assert.equal(result.selected.name,'Prior feature');
  assert.equal(result.selected.anchor.revision,'insert');assert.equal(result.view.center,109.5);
  assert.deepEqual(work,before);assert.deepEqual(result.priorContext.selected,saved.selected);
});
test('resume maps batch edits but never resurrects removed or partially surviving targets',()=>{
  const batch=workspace([{id:'b',type:'batch',payload:{actions:[{type:'edit',payload:{start:0,end:0,sequence:'AA'}},{type:'edit',payload:{start:0,end:1,sequence:''}}]}}]);
  assert.deepEqual(recoverResumeTarget(saved,batch).range,{start:5,end:9});
  for(const payload of [{start:4,end:8,sequence:''},{start:4,end:6,sequence:''}]){
    const result=recoverResumeTarget(saved,workspace([{id:'delete',type:'edit',payload}]));
    assert.equal(result.status,'unresolved');assert.deepEqual(result.priorContext.selected,saved.selected);assert.equal(result.selected,undefined);
  }
});
test('insertion inside a saved interval is explicitly unresolved, never silently widened',()=>{
  const event={id:'internal-insert',type:'edit',payload:{start:6,end:6,sequence:'AAA'}};
  const mapped=mapSelectionAfterEdit({...saved.range,kind:'interval',domain:'project'},initial,event);
  assert.equal(mapped.mappingStatus,'partially-mapped');
  assert.equal(mapped.end-mapped.start,7);
  const result=recoverResumeTarget(saved,workspace([event]));
  assert.equal(result.status,'unresolved');
  assert.deepEqual(result.priorContext.range,{start:4,end:8});
  assert.equal(result.range,undefined);assert.equal(result.selected,undefined);
});
test('resume refuses source replacement, absent lineage and mismatched revisions',()=>{
  const cases=[workspace([{id:'newload',type:'load',payload:{genome:'hg38',chrom:'chr1',start:100,sequence:initial.sequence}}]),{...workspace(),revision:1}, {...workspace(),state:{...initial,start:999}}];
  for(const work of cases)assert.equal(recoverResumeTarget(saved,work).status,'unresolved');
  assert.equal(recoverResumeTarget({...saved,sequenceRevision:'wrong'},workspace()).status,'unresolved');
  assert.equal(recoverResumeTarget({...saved,sequenceRevision:undefined},workspace([{id:'e',type:'edit',payload:{start:0,end:0,sequence:'A'}}])).status,'unresolved');
  assert.equal(recoverResumeTarget({...saved,sequenceRevision:undefined},workspace()).status,'resolved');
});
test('immutable reference targets and reference camera are not shifted by project edits',()=>{
  const prior={...saved,browseLocation:{genome:'hg38',chrom:'chr2',start:104,end:108},selected:{domain:'reference',genome:'hg38',chrom:'chr2',start:104,end:108,name:'Reference B'}};
  const result=recoverResumeTarget(prior,workspace([{id:'i',type:'edit',payload:{start:0,end:0,sequence:'AAA'}}]));
  assert.equal(result.status,'resolved');assert.deepEqual(result.selected,prior.selected);assert.equal(result.view.center,prior.view.center);
});
test('unresolved prior context survives subsequent resume without reinterpreting new offsets',()=>{
  const unresolved=recoverResumeTarget(saved,workspace([{id:'d',type:'edit',payload:{start:4,end:8,sequence:''}}]));
  assert.deepEqual(recoverResumeTarget({...saved,unresolvedTarget:unresolved},workspace()),unresolved);
});
