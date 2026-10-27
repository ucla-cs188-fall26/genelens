import test from 'node:test';
import assert from 'node:assert/strict';
import {optimize} from '../server/optimization.js';

test('real variant solver cannot distinguish absent inherited sample calls but accepts supplied reserved IDs',async()=>{
 const input={samples:['constructor','toString'],snps:[{id:'marker',cost:2,genotypes:{}}]};
 const absent=await optimize('variant-panel',input);
 assert.equal(absent.feasible,false);
 const supplied=await optimize('variant-panel',{...input,snps:[{...input.snps[0],genotypes:{constructor:0,toString:1}}]});
 assert.equal(supplied.feasible,true);
 assert.deepEqual(supplied.selected.map(row=>row.id),['marker']);
 assert.equal(supplied.objective,2);
});

test('real sequencing solver requires supplied reserved variant observations and uses only supplied objective weights',async()=>{
 const input={budget:10,individuals:[{id:'person',cost:1,variants:{v:0.5}}],depths:[{depth:1}],qualityScale:1,requiredCoverage:{constructor:0.1},weights:{}};
 assert.equal((await optimize('sequencing',input)).feasible,false);
 const supplied={...input,individuals:[{id:'person',cost:1,variants:{constructor:0.5}}]};
 const expected=0.5*(1-Math.exp(-1));
 for(const [weights,multiplier] of [[{},1],[{constructor:2},2]]){
  const result=await optimize('sequencing',{...supplied,weights});
  assert.equal(result.feasible,true);
  assert.deepEqual(result.selected.map(row=>row.id),['person']);
  assert.ok(Math.abs(result.objective-expected*multiplier)<1e-10);
  assert.ok(Math.abs(result.coverage.constructor.actual-expected)<1e-10);
  assert.equal(result.coverage.constructor.required,0.1);
 }
});

test('real flux solver treats missing reserved coefficients as zero and enforces explicitly supplied ones',async()=>{
 const input={metabolites:['constructor'],product:'toString',reactions:[{id:'toString',upper:3,stoichiometry:{}}],constraints:[{coefficients:{},op:'<=',rhs:1}]};
 const absent=await optimize('metabolic',input);
 assert.equal(absent.feasible,true);
 assert.equal(absent.fluxes.toString,3);
 const bounded=await optimize('metabolic',{...input,constraints:[{coefficients:{toString:2},op:'<=',rhs:1}]});
 assert.equal(bounded.feasible,true);
 assert.equal(bounded.fluxes.toString,0.5);
 const balanced=await optimize('metabolic',{...input,reactions:[{...input.reactions[0],stoichiometry:{constructor:2}}]});
 assert.equal(balanced.feasible,true);
 assert.ok(Math.abs(balanced.fluxes.toString)<1e-10);
});
