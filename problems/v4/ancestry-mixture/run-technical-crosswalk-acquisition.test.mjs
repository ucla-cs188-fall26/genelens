import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('./run-technical-crosswalk-acquisition.mjs',import.meta.url),'utf8');
const body=source.replace("import {acquireTechnicalCrosswalk} from './acquire-technical-crosswalk.mjs';",'');
const run=Object.getPrototypeOf(async function(){}).constructor;
test('actual caller rejects absent/unknown/extra flags before acquisition',async()=>{for(const args of [[],['--prepare-only'],['--metadata-root-go','extra']]){let calls=0;const process={argv:['node','SIMULATED_CALLER',...args],stderr:{write(){}},stdout:{write(){}},exitCode:0};await new run('process','acquireTechnicalCrosswalk',body)(process,()=>{calls++;});assert.equal(calls,0);assert.equal(process.exitCode,2);}});
test('actual caller exact explicit GO delegates once and publishes unreviewed result only',async()=>{let calls=0;const output=[],process={argv:['node','SIMULATED_CALLER','--metadata-root-go'],stderr:{write:message=>assert.fail(message)},stdout:{write:message=>output.push(JSON.parse(message))},exitCode:0};await new run('process','acquireTechnicalCrosswalk',body)(process,async options=>{calls++;assert.deepEqual(options,{rootGo:true});return {commit:'a'.repeat(40),sha256:'b'.repeat(64),byteLength:123};});assert.equal(calls,1);assert.equal(output[0].status,'COMPLETED_UNREVIEWED');assert.equal(output[0].scientificAcceptance,false);});
test('both exact ownership probes execute archived caller without acquisition authority or real waiting',async()=>{
 for(const kind of ['complete','timeout']){let acquisitionCalls=0;const output=[],delays=[],process={argv:['node','SIMULATED_CALLER','--ownership-probe-'+kind],stderr:{write:message=>assert.fail(message)},stdout:{write:message=>output.push(JSON.parse(message))}};
  await new run('process','acquireTechnicalCrosswalk','setTimeout',body)(process,()=>{acquisitionCalls++;},(resolve,ms)=>{delays.push(ms);resolve();});
  assert.equal(acquisitionCalls,0);assert.deepEqual(delays,[kind==='complete'?2000:3000]);assert.deepEqual(output,[{status:'PROBE_ONLY',kind,acquisitionInvoked:false}]);
 }
});
