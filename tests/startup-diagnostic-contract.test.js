import test from 'node:test';
import assert from 'node:assert/strict';
import {createStartupStageDiagnostic,STARTUP_PHASES} from '../server/startup-diagnostic.js';
const prefix='BIOLENS_SERVER_STARTUP ';
test('disabled startup diagnostic does not read clocks writers or their configuration getters',()=>{
 const diagnostic=createStartupStageDiagnostic({enabled:false,get readUptimeMs(){throw Error('disabled clock probe');},get write(){throw Error('disabled writer probe');}});
 assert.equal(diagnostic.mark('preload'),false);
});
test('enabled startup output contains finite phases and process uptime only',()=>{
 let time=0;const lines=[],diagnostic=createStartupStageDiagnostic({enabled:true,readUptimeMs:()=>++time,write:line=>lines.push(line)});
 for(const stage of STARTUP_PHASES)assert.equal(diagnostic.mark(stage),true);
 assert.ok(Object.isFrozen(STARTUP_PHASES));assert.equal(lines.length,14);
 for(const line of lines){assert.ok(line.startsWith(prefix)&&line.endsWith('\n'));const record=JSON.parse(line.slice(prefix.length));assert.deepEqual(Object.keys(record),['stage','uptimeMs']);assert.ok(STARTUP_PHASES.includes(record.stage));assert.ok(Number.isFinite(record.uptimeMs)&&record.uptimeMs>=0);}
});
test('duplicate and unknown labels are bounded without inspecting arbitrary objects',()=>{
 let clocks=0,probes=0;const lines=[],diagnostic=createStartupStageDiagnostic({enabled:true,readUptimeMs:()=>++clocks,write:line=>lines.push(line)}),unknown=new Proxy({},{get(){probes++;throw Error('data probe');}});
 diagnostic.mark(unknown);diagnostic.mark('/SIMULATED/private/path');diagnostic.mark('unknown');assert.equal(clocks,0);assert.equal(probes,0);
 for(let repeat=0;repeat<100;repeat++)for(const stage of STARTUP_PHASES)diagnostic.mark(stage);
 assert.equal(lines.length,14);assert.equal(clocks,14);
});
test('invalid or backwards uptime never emits nonfinite or misleading records',()=>{
 const values=[NaN,Infinity,-1,'private',{},10,9,11],lines=[],diagnostic=createStartupStageDiagnostic({enabled:true,readUptimeMs:()=>values.shift(),write:line=>lines.push(line)});
 STARTUP_PHASES.slice(0,8).forEach(stage=>diagnostic.mark(stage));
 assert.deepEqual(lines.map(line=>JSON.parse(line.slice(prefix.length)).uptimeMs),[10,11]);
});
test('diagnostic clock and output errors cannot alter startup failure or control flow',()=>{
 const clock=createStartupStageDiagnostic({enabled:true,readUptimeMs(){throw Error('SIMULATED clock');},write(){throw Error('must not write');}}),writer=createStartupStageDiagnostic({enabled:true,readUptimeMs:()=>0,write(){throw Error('SIMULATED pipe');}});
 assert.doesNotThrow(()=>clock.mark('init-begin'));assert.doesNotThrow(()=>writer.mark('init-begin'));
});
test('invalid diagnostic setup cannot escape into server initialization',()=>{
 assert.equal(createStartupStageDiagnostic(null).mark('init-begin'),false);
 assert.equal(createStartupStageDiagnostic({get enabled(){throw Error('SIMULATED setup');}}).mark('init-begin'),false);
});
