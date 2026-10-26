import test from 'node:test';import assert from 'node:assert/strict';
import {optimize} from '../server/optimization.js';import {installDesignToolRoutes} from '../server/design-tool-routes.js';import {codonContextBinding} from '../shared/analysis-binding.js';
import {codonOptimizerEligibility} from '../shared/codon-optimizer-eligibility.js';
const linked=code=>codonContextBinding({status:'ready',cds:'ATGTGA',protein:'MW',transcript:{geneticCode:code}},{}).derived;
for(const [label,input]of [['linked alternate',linked(2)],['linked unresolved',linked(null)],['manual alias',{protein:'MW',translationTable:2}],['contradictory aliases',{protein:'MW',geneticCode:1,translationTable:2}]]){
 test(`${label} cannot silently execute standard-code codon optimization`,async()=>{await assert.rejects(optimize('codon',input),/standard.*code.*1|code.*unsupported|unresolved/i);});
 test(`${label} actual route refuses before workspace dispatch or solver`,async()=>{
  const routes=new Map(),calls=[];installDesignToolRoutes({post:(path,...handlers)=>routes.set(path,handlers.at(-1))},{authorize(){},limited(){},executeSolver:async()=>{calls.push('solver');return {};},workspace:()=>{calls.push('workspace');return {};},optimizationExecutionContext(){calls.push('context');},dispatchComputation:async()=>{calls.push('dispatch');return {};},save(){}});
  const handler=routes.get('/api/optimize/:kind');await assert.rejects(handler({body:{...input,computation:{workspaceId:'A'}},params:{kind:'codon'},auth:{userId:'u'}},{json(){calls.push('response');}}),error=>error.status===400&&/standard|unresolved/i.test(error.message));assert.deepEqual(calls,[]);
 });
}
test('original implicit and explicit standard-code inputs preserve exact supported result',async()=>{
 const input={protein:'MW',gcMin:0,gcMax:1};const original=await optimize('codon',input);assert.equal(original.sequence,'ATGTGG');assert.deepEqual(await optimize('codon',{...input,geneticCode:1}),original);assert.deepEqual(await optimize('codon',{...input,translationTable:1}),original);
});
test('retained transcript code cannot contradict explicit code metadata or imply an unresolved standard interpretation',()=>{
 for(const code of [2,null,undefined,'1'])assert.equal(codonOptimizerEligibility({protein:'MW',geneticCode:1,codonSourceContext:{transcript:{geneticCode:code}}}).available,false);
 assert.equal(codonOptimizerEligibility({protein:'MW',geneticCode:1,translationTable:1,codonSourceContext:{transcript:{geneticCode:1}}}).available,true);assert.equal(codonOptimizerEligibility({protein:'MW'}).available,true);
});
