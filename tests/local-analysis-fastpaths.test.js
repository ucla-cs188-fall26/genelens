import test from 'node:test';
import assert from 'node:assert/strict';
import {compareMotifScans} from '../shared/automatic-analysis.js';
import {createMotifScanner} from '../shared/motif-scanner.js';
test('empty comparison requires no base mapping but preserves capped completeness and absence caveat',()=>{
  const state={get sequenceRevision(){throw Error('No mapping needed');}};
  for(const beforeCap of [false,true])for(const afterCap of [false,true]){
    const result=compareMotifScans({hits:[],capped:beforeCap},{hits:[],capped:afterCap},state);
    assert.deepEqual(result.changes,[]);assert.equal(result.complete,!beforeCap&&!afterCap);assert.match(result.policy,/cannot establish absence/);
  }
});
test('reporting fast path equals unfiltered oracle at strict/equal/both-strand thresholds without changing statistical family',()=>{
  const profile=[{A:.7,C:.1,G:.1,T:.1},{A:.1,C:.6,G:.2,T:.1}],background={A:.4,C:.1,G:.2,T:.3};
  for(const sequence of ['AACCGGTTACGT','NACGTAAN','AAAA','TTTT','']){
    const full=createMotifScanner().scan(sequence,{motifs:[{id:'p',profile,threshold:-1000}],background,cap:10000});
    const thresholds=[-1000,0,1000,...full.hits.flatMap(hit=>hit.strandScores.map(item=>item.score))];
    for(const threshold of thresholds){
      const actual=createMotifScanner().scan(sequence,{motifs:[{id:'p',profile,threshold}],background,cap:10000});
      const expected=full.hits.flatMap(hit=>{const strandScores=hit.strandScores.filter(match=>match.score>=threshold);if(!strandScores.length)return [];const best=strandScores.slice().sort((a,b)=>b.score-a.score)[0];return [{...hit,strand:strandScores.length===2?'±':strandScores[0].strand,strands:strandScores.map(match=>match.strand),strandScores,score:best.score,pValue:best.pValue,adjustedPValue:best.adjustedPValue}];});
      assert.deepEqual(actual.hits,expected);assert.equal(actual.total,expected.length);assert.deepEqual(actual.coverage,full.coverage);assert.deepEqual(actual.statisticalScope,full.statisticalScope);
    }
  }
});
