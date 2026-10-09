import test from 'node:test';
import assert from 'node:assert/strict';
import {visibleHistoryDiff,historyComparisonTarget} from '../shared/visible-history-diff.js';
import {initialState,applyAction,replay} from '../shared/model.js';
import {diffChars} from 'diff';
test('intended draft comparison is owner/locus scoped and cannot rewrite replay or acknowledged history',()=>{
  const initial=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'x',start:0,sequence:'ACGT'}});
  const work={id:'w',state:initial,initial,events:[],revision:0};
  const draft={owner:'w',genome:'custom',chrom:'x',start:0,sequence:'TTGT',operationId:'pending'};
  const before=structuredClone(work);
  assert.deepEqual(historyComparisonTarget(work,draft,null),{sequence:'TTGT',isDraft:true});
  const target=historyComparisonTarget(work,draft,null);
  assert.deepEqual(visibleHistoryDiff({work,sequence:target.sequence,fromRevision:0,shownPanel:'history',historyIndex:null},{replay,diffChars}),diffChars('ACGT','TTGT'));
  for(const patch of [{owner:'other'},{genome:'hg38'},{chrom:'y'},{start:1},{sequence:'ACGT'}])assert.deepEqual(historyComparisonTarget(work,{...draft,...patch},null),{sequence:'ACGT',isDraft:false});
  assert.equal(historyComparisonTarget(work,draft,0).isDraft,false);
  assert.equal(historyComparisonTarget({...work,events:[{id:'pending',type:'edit'}]},draft,null).isDraft,false);
  assert.deepEqual(work,before);
});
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
