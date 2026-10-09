import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changedInputFields, editedInputOwnership, mergeLinkedFields, mergeLinkedDraft, codonContextBinding, selectedPrimerTarget, proposalApplicability } from '../shared/analysis-binding.js';
import { createAnalysisRun, finishAnalysisRun, analysisCurrency } from '../shared/analysis-run.js';

test('codon binding clears inherited opposite input without inventing omitted fields',()=>{
  for(const [owned,opposite,value] of [['protein','sequence','MAGA'],['sequence','protein','ATGGCT']]){
    const ownership={[owned]:'user-supplied'},input={[owned]:value};
    assert.deepEqual(codonContextBinding(null,ownership,input).derived,{});
    assert.deepEqual(codonContextBinding(null,ownership,{...input,[opposite]:'inherited'}).derived,{[opposite]:''});
    assert.deepEqual(codonContextBinding(null,{...ownership,[opposite]:'user-supplied'},{...input,[opposite]:'explicit'}).derived,{});
  }
});

test('unchanged bindings preserve raw draft formatting and still record field ownership',()=>{
  const text=' { "sequence" : "AAAA", "pattern": "AA" }\n';
  const same=mergeLinkedDraft(text,{sequence:'AAAA'},{});
  assert.equal(same.text,text);assert.equal(same.ownership.sequence,'linked');
  assert.equal(same.ownership.pattern,'defaulted');
  const pinned=mergeLinkedDraft(text,{sequence:'CCCC'},{sequence:'user-supplied'});
  assert.equal(pinned.text,text);assert.equal(pinned.ownership.sequence,'user-supplied');
  const changed=mergeLinkedDraft(text,{sequence:'CCCC'},same.ownership);
  assert.deepEqual(JSON.parse(changed.text),{sequence:'CCCC',pattern:'AA'});
  assert.equal(changed.ownership.sequence,'linked');
});

test('non-object JSON remains an editable invalid draft instead of becoming derived input',()=>{
  for(const text of ['null','[]','"unfinished object"','17','false']){
    const owner={pattern:'user-supplied'},merged=mergeLinkedDraft(text,{sequence:'ACGT'},owner);
    assert.equal(merged.text,text);assert.equal(merged.ownership,owner);
    assert.equal(editedInputOwnership('{"pattern":"AA"}',text,owner),owner);
  }
});

test('linked fields refresh while deliberate and imported field overrides remain pinned',()=>{
  const previous={sequence:'AAAA',pattern:'AA',threshold:0.5};
  assert.deepEqual(changedInputFields(previous,{...previous,pattern:'CC'}),['pattern']);
  const result=mergeLinkedFields({...previous,pattern:'CC'},{sequence:'TTTT',pattern:'TT'},{pattern:'user-supplied'});
  assert.equal(result.values.sequence,'TTTT');assert.equal(result.values.pattern,'CC');
  assert.equal(result.ownership.sequence,'linked');assert.equal(result.ownership.threshold,'defaulted');
});
test('primer preparation uses the exact selected interval, never document midpoint',()=>{
  assert.deepEqual(selectedPrimerTarget('A'.repeat(10000),{start:9000,end:9020}),{id:'selected-target',start:9000,end:9020});
  assert.equal(selectedPrimerTarget('ACGT',{start:2,end:2}),null);
  assert.equal(selectedPrimerTarget('ACGT',{start:3,end:5}),null);
});
test('immutable run output, workspace ownership, presentation-independent freshness and proposal conflict',async()=>{
  const state={genome:'custom',chrom:'construct',start:0,sequence:'ACGT'},input={sequence:'ACGT'};
  const run=await createAnalysisRun({module:'codon',input,state,workspaceId:'A',ownership:{sequence:'linked'}});
  const output={sequence:'ATGT'}; const completed=finishAnalysisRun(run,'completed',{output});
  input.sequence='AAAA';output.sequence='CCCC';
  assert.equal(completed.inputs.sequence,'ACGT');assert.equal(completed.output.sequence,'ATGT');assert.equal(completed.workspaceId,'A');
  assert.equal(analysisCurrency(completed,{...state,view:{level:'gene'},annotations:[{}]}),'current');
  assert.equal(proposalApplicability(completed,{...state,sequence:'TTTT'}).applicable,false);
  assert.equal(proposalApplicability(completed,state).applicable,true);
});
