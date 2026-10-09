import test from 'node:test';
import assert from 'node:assert/strict';
import {visibleHistoryDiff} from '../shared/visible-history-diff.js';
import {initialState,applyAction,replay} from '../shared/model.js';
import {diffChars} from 'diff';
test('hidden history and replay never invoke expensive replay or diff consumers',()=>{
  const denied=()=>{throw Error('Hidden computation');},adapters={replay:denied,diffChars:denied};
  for(const shownPanel of ['explore','edit','analysis','history'])for(const historyIndex of [null,0,1]){
    if(shownPanel==='history'&&historyIndex===null)continue;
    assert.deepEqual(visibleHistoryDiff({work:{},sequence:'A'.repeat(100000),fromRevision:0,shownPanel,historyIndex},adapters),[]);
  }
});
test('opening/reopening history computes current sequence and requested baseline revision',()=>{
  const initial=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'x',start:0,sequence:'ACGT'}}),events=[{id:'one',type:'edit',payload:{start:0,end:1,sequence:'T'}}];
  let work={initial,events,revision:1},sequence=replay(initial,events).sequence;
  const calculate=(shownPanel,fromRevision=0)=>visibleHistoryDiff({work,sequence,fromRevision,shownPanel,historyIndex:null},{replay,diffChars});
  assert.deepEqual(calculate('history'),diffChars('ACGT','TCGT'));assert.deepEqual(calculate('explore'),[]);
  events.push({id:'two',type:'edit',payload:{start:1,end:2,sequence:'G'}});work={...work,revision:2};sequence=replay(initial,events).sequence;
  assert.deepEqual(calculate('history'),diffChars('ACGT','TGGT'));assert.deepEqual(calculate('history',1),diffChars('TCGT','TGGT'));
  assert.deepEqual(calculate('history',99),diffChars('TGGT','TGGT'));
});
