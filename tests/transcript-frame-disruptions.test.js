import test from 'node:test';
import assert from 'node:assert/strict';
import {reviseSequence} from '../shared/coordinate-model.js';
import {localConsequences} from '../shared/transcript-consequences.js';

const baseline={genome:'custom',chrom:'x',start:0,sequence:'ATGAAACCCGGGTAA',reference:'ATGAAACCCGGGTAA'};
const model=strand=>({id:'tx',strand,geneticCode:1,cdsStart:0,cdsEnd:15,exons:[{start:0,end:15}]});
function edit(state,start,end,sequence,id){const operation={start,end,sequence};return {...state,sequenceRevision:reviseSequence(state,operation,id),sequence:state.sequence.slice(0,start)+sequence+state.sequence.slice(end)};}
for(const strand of ['+','-'])test(`${strand} compensating indels retain mapped phase disruption despite restored net frame`,()=>{
  const removed=edit(baseline,9,10,'','delete');
  const draft=edit(removed,4,4,'T','insert');
  const result=localConsequences(draft,model(strand));
  assert.equal(result.status,'ready');assert.equal(result.frameChanged,false);
  assert.equal(result.frameDisruptions.intervals.length,1);
  assert.deepEqual(result.frameDisruptions.intervals[0],{start:5,end:10,phaseOffset:strand==='+'?1:2,firstSource:strand==='+'?4:8,lastSource:strand==='+'?8:4});
  assert.equal(result.frameDisruptions.unmappedBases,1);
  assert.equal(baseline.sequence,baseline.reference);
});
test('substitutions and in-frame deletions do not invent phase displacement',()=>{
  assert.equal(localConsequences(edit(baseline,4,5,'G','sub'),model('+')).frameDisruptions.intervals.length,0);
  const result=localConsequences(edit(baseline,6,9,'','del3'),model('+'));
  assert.equal(result.frameChanged,false);assert.equal(result.frameDisruptions.intervals.length,0);
});
test('an uncompensated insertion reports net shift and unassessed terminal bases separately',()=>{
  const result=localConsequences(edit(baseline,4,4,'T','ins'),model('+'));
  assert.equal(result.frameChanged,true);assert.equal(result.frameDisruptions.unassessedTrailingBases,1);
  assert.ok(result.frameDisruptions.intervals.length>0);
});
