import test from 'node:test';
import assert from 'node:assert/strict';
import {startupFixtureObservation} from './helpers/startup-fixture-observation.js';
import {STARTUP_PHASES} from '../server/startup-diagnostic.js';
const line=(stage,uptimeMs)=>'BIOLENS_SERVER_STARTUP '+JSON.stringify({stage,uptimeMs})+'\r\n';
test('disabled startup fixture observation never reads its output sink or records diagnostics',()=>{
 const observer=startupFixtureObservation({enabled:false,get write(){throw Error('disabled sink accessed');}});
 observer.feed(line('preload',1));assert.equal(observer.finish('timeout'),null);
});
test('startup observation accepts split original stages and emits one exact bounded child receipt',()=>{
 const output=[],observer=startupFixtureObservation({enabled:true,pid:42,status:'submitting',write:value=>output.push(value)});
 for(const [index,stage] of STARTUP_PHASES.entries()){const value=line(stage,index);observer.feed(Buffer.from(value.slice(0,13)));observer.feed(value.slice(13));}
 const result=observer.finish('listening');assert.equal(result.pid,42);assert.equal(result.status,'submitting');assert.equal(result.outcome,'listening');assert.deepEqual(result.records,STARTUP_PHASES.map((stage,uptimeMs)=>({stage,uptimeMs})));assert.equal(result.invalid,false);assert.equal(result.overflow,false);assert.equal(output.length,1);assert.ok(output[0].length<2048);assert.equal(observer.finish('timeout'),null);
});
test('startup observation rejects duplicate/backward/foreign fields and never exports raw stderr',()=>{
 const output=[],observer=startupFixtureObservation({enabled:true,pid:7,status:'PRIVATE',write:value=>output.push(value)});
 observer.feed('C:/PRIVATE/input.fa\n'+line('preload',3)+line('preload',4)+line('lineage-begin',2)+'BIOLENS_SERVER_STARTUP {"stage":"walk-end","uptimeMs":5,"private":"PRIVATE"}\n');
 observer.feed(Buffer.from('x'.repeat(20000)));const result=observer.finish('timeout');assert.equal(result.status,null);assert.deepEqual(result.records,[{stage:'preload',uptimeMs:3}]);assert.equal(result.invalid,true);assert.equal(result.overflow,true);assert.equal(output[0].includes('PRIVATE'),false);assert.ok(output[0].length<2048);
});
