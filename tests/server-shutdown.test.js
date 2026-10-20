import test from 'node:test';
import assert from 'node:assert/strict';
import {createServerShutdown} from '../server/server-shutdown.js';
const tick=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
function fixture(overrides={}){
 const calls=[],exits=[],errors=[];let deadline,closed;
 const server={close(fn){calls.push('close');closed=fn;},closeAllConnections(){calls.push('force-close');}};
 const owner=createServerShutdown({server,peers:new Map([['a',{socket:{close(){calls.push('peer');}}}]]),save:async()=>calls.push('save'),stopWorkers:async()=>calls.push('workers'),drainBackground:async()=>calls.push('background'),clearHeartbeat:()=>calls.push('heartbeat'),schedule(fn,ms){calls.push(['deadline',ms]);deadline=fn;return 1;},cancel:()=>calls.push('cancel'),exit:code=>exits.push(code),report:error=>errors.push(error),...overrides});
 return {owner,calls,exits,errors,close:()=>closed(),deadline:()=>deadline()};
}
test('single-flight signals install deadline first and save only after HTTP drain',async()=>{
 const f=fixture(),flight=f.owner.start();assert.equal(f.owner.start(),flight);assert.equal(f.owner.isStopping(),true);await tick();
 assert.deepEqual(f.calls[0],['deadline',10000]);assert.equal(f.calls.includes('save'),false);f.close();assert.equal(await flight,0);assert.deepEqual(f.exits,[0]);assert.equal(f.calls.filter(x=>x==='workers').length,2);assert.ok(f.calls.indexOf('save')>f.calls.lastIndexOf('workers'));
});
for(const phase of ['save','stopWorkers','drainBackground','http'])test(`hung ${phase} cannot outlive total deadline`,async()=>{
 const never=new Promise(()=>{}),f=fixture(phase==='http'?{}:{[phase]:()=>never}),flight=f.owner.start();await tick();if(phase!=='http')f.close();await tick();f.deadline();assert.equal(await flight,1);assert.deepEqual(f.exits,[1]);assert.ok(f.calls.includes('force-close'));
});
test('worker failure still attempts final save but exits nonzero',async()=>{
 const f=fixture({stopWorkers:async()=>{throw new Error('worker failure');}}),flight=f.owner.start();await tick();f.close();assert.equal(await flight,1);assert.ok(f.calls.includes('save'));assert.equal(f.errors.length,2);
});
test('late save resolution after deadline cannot publish success',async()=>{
 let release;const f=fixture({save:()=>new Promise(resolve=>{release=resolve;})}),flight=f.owner.start();await tick();f.close();await tick();f.deadline();assert.equal(await flight,1);release();await tick();assert.deepEqual(f.exits,[1]);
});
test('late rejected worker and throwing diagnostics retain deadline outcome',async()=>{
 let reject;const f=fixture({stopWorkers:()=>new Promise((resolve,fail)=>{reject=fail;}),report:()=>{throw new Error('logger');}}),flight=f.owner.start();await tick();f.deadline();assert.equal(await flight,1);reject(new Error('late'));await tick();assert.deepEqual(f.exits,[1]);
});
