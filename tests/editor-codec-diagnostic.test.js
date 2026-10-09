import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeEditorDraftSync} from '../shared/editor-draft-codec.js';
import {diagnosticTriggerLabels} from '../shared/phase-diagnostic.js';
const fixture=()=>({sequence:'TAAA',parentSequence:'AAAA',journal:{baseSequence:'AAAA',baseRevision:0,source:{genome:'custom',chrom:'x',start:0},operations:[{id:'op',payload:{start:0,end:1,sequence:'T'},expectedSequence:'AAAA',nextSequence:'TAAA'}]}});
test('codec substage observer preserves bytes, order and failure boundaries; observer errors isolated',()=>{
 const input=fixture(),before=structuredClone(input),labels=[],expected=['prepare','canonical','utf8','hash','envelope'].flatMap(stage=>[`editor-codec-${stage}-begin`,`editor-codec-${stage}-end`]);
 const plain=encodeEditorDraftSync(input),observed=encodeEditorDraftSync(input,{observe:label=>labels.push(label)});
 assert.equal(observed,plain);assert.deepEqual(labels,expected);assert.deepEqual(input,before);
 assert.ok(expected.every(label=>diagnosticTriggerLabels.has(label)));assert.equal(diagnosticTriggerLabels.has('editor-codec-raw-DNA'),false);
 assert.equal(encodeEditorDraftSync(input,{observe(){throw Error('observer failure');}}),plain);
 const bad={...input,sequence:'!'},failed=[];let baseline;
 try{encodeEditorDraftSync(bad);}catch(error){baseline=error.message;}
 assert.throws(()=>encodeEditorDraftSync(bad,{observe:label=>failed.push(label)}),error=>error.message===baseline);
 assert.deepEqual(failed,['editor-codec-prepare-begin']);
});
