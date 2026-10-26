import test from 'node:test';import assert from 'node:assert/strict';
import {optimize} from '../server/optimization.js';import {installDesignToolRoutes} from '../server/design-tool-routes.js';import {codonContextBinding} from '../shared/analysis-binding.js';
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
