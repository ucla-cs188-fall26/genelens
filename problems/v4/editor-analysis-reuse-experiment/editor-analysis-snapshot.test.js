import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareEditorAnalysisDraft} from './editor-analysis-snapshot.js';
import {prepareAnalysisDraft} from '../../../shared/automatic-analysis.js';
import {canonicalEditorEditSequences} from '../../../shared/editor-strand-snapshot.js';
import {reverseComplement} from '../../../shared/model.js';

const source=sequence=>({sequence,reference:sequence,genome:'hg38',chrom:'chr1',start:1000});
const apply=(sequence,edit)=>sequence.slice(0,edit.start)+edit.sequence+sequence.slice(edit.end);
for(const edit of [{start:0,end:1,sequence:'T'},{start:4,end:4,sequence:'NN'},{start:2,end:6,sequence:''},{start:2,end:4,sequence:'GG'}])
  test(`captured sequence preserves full revision for ${JSON.stringify(edit)}`,()=>{
    const state=source('ACGTACGT'),canonical={expected:state.sequence,next:apply(state.sequence,edit)};
    assert.deepEqual(prepareEditorAnalysisDraft(state,null,edit,'edit1',canonical),prepareAnalysisDraft(state,null,edit,'edit1'));
  });
test('queued draft remains the revision parent even after a collaborator acknowledgment',()=>{
  const original=source('ACGTACGT'),first=prepareAnalysisDraft(original,null,{start:0,end:1,sequence:'T'},'first');
  const acknowledged={...original,sequence:'GGGTACGT'},edit={start:3,end:4,sequence:'A'};
  const canonical={expected:first.sequence,next:apply(first.sequence,edit)};
  assert.deepEqual(prepareEditorAnalysisDraft(acknowledged,first,edit,'queued',canonical),prepareAnalysisDraft(acknowledged,first,edit,'queued'));
});
test('reverse display uses captured canonical snapshots without reversing publication twice',()=>{
  const state=source('AACCGGTA'),display=reverseComplement(state.sequence),displayEdit={start:1,end:2,sequence:'A'};
  const canonical=canonicalEditorEditSequences({expected:display,next:apply(display,displayEdit),authoritative:state.sequence,displayedAuthoritative:display,reverse:true});
  const edit={start:6,end:7,sequence:'T'};
  assert.deepEqual(prepareEditorAnalysisDraft(state,null,edit,'reverse',canonical),prepareAnalysisDraft(state,null,edit,'reverse'));
});
test('mismatched parent, replacement, prefix and suffix all use the original fallback',()=>{
  const state=source('ACGTACGT'),edit={start:2,end:4,sequence:'NN'},expected=prepareAnalysisDraft(state,null,edit,'fallback');
  for(const canonical of [null,{expected:'other',next:expected.sequence},{expected:state.sequence,next:'ACAAACGT'},{expected:state.sequence,next:'TCNNACGT'},{expected:state.sequence,next:'ACNNACGA'},{expected:state.sequence,next:'ACNNACGTA'}])
    assert.deepEqual(prepareEditorAnalysisDraft(state,null,edit,'fallback',canonical),expected);
});
test('unknown prior mapping stays unknown-parent behavior, not a fabricated source revision',()=>{
  const state=source('ACGTACGT'),previous={sequence:'TCGTACGT',sequenceRevision:null},edit={start:2,end:3,sequence:'N'};
  assert.deepEqual(prepareEditorAnalysisDraft(state,previous,edit,'unknown',{expected:previous.sequence,next:apply(previous.sequence,edit)}),prepareAnalysisDraft(state,previous,edit,'unknown'));
});
test('dense first and last substitutions preserve exact sequence and revision',()=>{
  const state=source('ACGT'.repeat(25000));
  for(const start of [0,99999]){const edit={start,end:start+1,sequence:'N'};assert.deepEqual(prepareEditorAnalysisDraft(state,null,edit,'dense',{expected:state.sequence,next:apply(state.sequence,edit)}),prepareAnalysisDraft(state,null,edit,'dense'));}
});
