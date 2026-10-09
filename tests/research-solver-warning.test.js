import test from 'node:test';
import assert from 'node:assert/strict';
import {researchSolverWarning} from '../shared/research-solver-warning.js';

test('completed simulation warns about failed months without calling zero benefit an optimum',()=>{
  const warning=researchSolverWarning({metrics:{solver_failures:12,expected_benefit:0},monthly:[]});
  assert.match(warning.title,/solver failures/);assert.match(warning.message,/12 reported/);assert.match(warning.message,/not evidence that the optimum is zero/);
});
test('feasible time-limited incumbents are distinct from failed or optimal solutions',()=>{
  const warning=researchSolverWarning({metrics:{solver_failures:0},monthly:[{feasible:true,solver_status:'maxTimeLimit'},{feasible:true,solver_status:'optimal'}]});
  assert.match(warning.message,/1 displayed/);assert.match(warning.message,/not proven optimal/);
  assert.equal(researchSolverWarning({monthly:[{feasible:true,solver_status:'optimal'}]}),null);
});
test('missing aggregate count does not turn sampled rows into a global failure count',()=>{
  for(const solver_failures of [undefined,null,-1,NaN,1.5,'3',0]){
    const warning=researchSolverWarning({metrics:{solver_failures},monthly:[{feasible:false,solver_status:'maxTimeLimit'}],sampling:{monthly:{partial:true,total:60,returned:1}}});
    assert.match(warning.message,/1 displayed/);assert.doesNotMatch(warning.message,/reported month/);
  }
  assert.equal(researchSolverWarning(null),null);
  assert.equal(researchSolverWarning({metrics:{solver_failures:0}}),null);
});
