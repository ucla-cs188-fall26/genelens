// Source-bound unit fixtures only; no subprocess, metadata or dataset access.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {EventEmitter} from 'node:events';
const caller=await readFile(new URL('./standard-json-v2-owned-caller.mjs',import.meta.url),'utf8');
const driver=await readFile(new URL('./standard-json-v2-supervised-driver.mjs',import.meta.url),'utf8');
const spawnBody=caller.slice(caller.indexOf("  child.once('spawn'"),caller.indexOf("  child.once('error'"));
assert.ok(spawnBody.includes('externalOwner.onSpawn'));
const driverHelpers=driver.slice(driver.indexOf('const input=Buffer.alloc(68)'),driver.indexOf('\ntry{'));
assert.ok(driverHelpers.includes('async function admit'));
const turn=()=>new Promise(resolve=>setImmediate(resolve));
function callerFixture(owner){
 const child=new EventEmitter(),writes=[],control={expired:false},frame=Buffer.from('IMMUTABLE-FIXTURE-FRAME');let destroyed=0;
 child.pid=123;child.stdin={end:value=>writes.push(value),destroy:()=>{destroyed++;}};
 const fixture=Function('child','externalOwner','frameCopy','control',`const check=()=>{if(control.expired)throw Error('Caller deadline retired');};let settled=false,failure=null;const fail=reason=>{failure??=reason;};${spawnBody};return {settle:()=>{settled=true;},failure:()=>failure};`)(child,owner,frame,control);
 return {...fixture,child,writes,control,frame,destroyed:()=>destroyed};
}
test('actual spawn body withholds exact DATA frame until owner resolves once',async()=>{
 let release,calls=0;const gate=new Promise(resolve=>{release=resolve;});
 const f=callerFixture({onSpawn:pid=>{calls++;assert.equal(pid,123);return gate;}});
 f.child.emit('spawn');await turn();assert.equal(f.writes.length,0);release();await turn();
 assert.equal(f.writes.length,1);assert.equal(f.writes[0],f.frame);assert.equal(calls,1);
 f.child.emit('spawn');await turn();assert.equal(f.writes.length,1);
});
test('actual spawn body rejects owner failure and local retirement without DATA',async()=>{
 for(const expired of [false,true]){let release,reject;const gate=new Promise((yes,no)=>{release=yes;reject=no;});const f=callerFixture({onSpawn:()=>gate});
  f.child.emit('spawn');await turn();if(expired){f.control.expired=true;release();}else reject(Error('fixed refusal'));
  await turn();assert.equal(f.writes.length,0);assert.equal(f.destroyed(),1);assert.equal(f.failure(),'OWNER_OBSERVATION_ERROR');
 }
});
test('actual spawn body cannot enqueue DATA after original terminal settled',async()=>{
 let release;const gate=new Promise(resolve=>{release=resolve;});const f=callerFixture({onSpawn:()=>gate});f.child.emit('spawn');await turn();f.settle();release();await turn();assert.equal(f.writes.length,0);
});
function driverFixture(){
 const stdin=new EventEmitter(),queue=[],records=[];let readRequests=0;
 stdin.read=size=>{assert.equal(size,1);readRequests++;return queue.length?Buffer.from([queue.shift()]):null;};
 const process={stdin,stdout:{write:(bytes,callback)=>{records.push(bytes);callback();}}};
 const c={nonce:'a'.repeat(64)};
 const functions=Function('process','c',driverHelpers+'\nreturn {admit};')(process,c);
 const token=phase=>{const value=Buffer.alloc(67);value[0]=33;value[1]=phase;for(let i=0;i<64;i++)value[i+2]=97;value[66]=10;return value;};
 return {...functions,records,token,feed(bytes){queue.push(...bytes);stdin.emit('readable');},end(){stdin.emit('end');},tick(){stdin.emit('readable');},readRequests:()=>readRequests};
}
test('actual fixed-byte driver requires P token AND EOF; ready records are fixed77',async()=>{
 const f=driverFixture();const node=f.admit(78,123);await turn();assert.equal(f.records[0].length,77);assert.equal(f.records[0][0],64);assert.equal(f.records[0][1],78);assert.equal(f.records[0].subarray(66,76).toString('ascii'),'0000000123');
 f.feed(f.token(78));await node;const python=f.admit(80,456);let done=false;python.then(()=>{done=true;});await turn();f.feed(f.token(80));await turn();assert.equal(done,false);f.end();await python;assert.equal(done,true);assert.equal(f.records.length,2);assert.equal(f.records[1].length,77);assert.ok(f.readRequests()<=270);
});
test('actual fixed-byte driver rejects wrong nonce/phase and trailing P input',async()=>{
 for(const fault of ['nonce','phase','trailing']){const f=driverFixture(),node=f.admit(78,123);
  if(fault==='trailing'){await turn();f.feed(f.token(78));await node;const python=f.admit(80,456),rejected=assert.rejects(python,/Admission refused/);await turn();f.feed(Buffer.concat([f.token(80),Buffer.from([1])]));await rejected;}
  else{const denied=assert.rejects(node,/Admission refused/);await turn();const token=f.token(78);token[fault==='nonce'?2:1]=fault==='nonce'?98:80;f.feed(token);await denied;}
 }
});
test('actual driver bounds null reads and refuses EOF before complete release',async()=>{
 for(const mode of ['nulls','eof']){const f=driverFixture(),pending=f.admit(78,123),rejected=assert.rejects(pending,/Admission refused/);await turn();if(mode==='eof')f.end();else for(let i=0;i<300;i++)f.tick();await rejected;assert.ok(f.readRequests()<=270);}
});
