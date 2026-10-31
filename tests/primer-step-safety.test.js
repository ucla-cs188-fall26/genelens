import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {EventEmitter} from 'node:events';
import {primerCandidates} from '../server/optimization.js';

// Invalid inputs ONLY run the actual export in a created child. This deadline
// is a test safety watchdog, never an application performance measurement.
async function isolatedStep(expression,{spawnChild=spawn,schedule=setTimeout,clearSchedule=clearTimeout}={}){
 const url=new URL('../server/optimization.js',import.meta.url).href;
 const code=`import {primerCandidates} from ${JSON.stringify(url)};try{primerCandidates({sequence:'A'.repeat(100),step:${expression}});process.stdout.write(JSON.stringify({status:'resolved'}));}catch(error){process.stdout.write(JSON.stringify({status:'rejected',message:error.message}));}`;
 return new Promise((resolve,reject)=>{
  const child=spawnChild(process.execPath,['--input-type=module','--eval',code],{windowsHide:true,stdio:['ignore','pipe','pipe']});
  let out='',err='',timedOut=false,overflow=false,cleanup;
  const stop=()=>{try{child.kill('SIGKILL');}catch(error){reject(error);}};
  const timer=schedule(()=>{timedOut=true;stop();cleanup=schedule(()=>reject(Error('Owned invalid-input child did not close after termination.')),2000);},2000);
  child.stdout.on('data',chunk=>{if(Buffer.byteLength(out)+chunk.length>2048){overflow=true;stop();}else out+=chunk.toString();});
  child.stderr.on('data',chunk=>{if(Buffer.byteLength(err)+chunk.length>4096){overflow=true;stop();}else err+=chunk.toString();});
  child.on('error',error=>{clearSchedule(timer);clearSchedule(cleanup);reject(error);});
  child.on('close',(exitCode,signal)=>{clearSchedule(timer);clearSchedule(cleanup);
   // A delayed close notification can follow the watchdog even though the owned
   // process exited normally. Keep that observation separate from termination;
   // the original2s kill/cleanup and rejected-protocol assertions still apply.
   resolve({pid:child.pid,timedOut:timedOut&&!(exitCode===0&&signal===null),watchdogFired:timedOut,overflow,exitCode,signal,out,err});});
 });
}
for(const [label,expression]of [['zero','0'],['negative','-1'],['fractional','0.5'],['unsafe integer','Number.MAX_SAFE_INTEGER+1'],['infinite','Infinity'],['NaN','NaN'],['numeric string',"'5'"],['empty string',"''"],['boolean','false'],['object','{}']]){
 test(`actual primer export rejects ${label} step in owned child`,async t=>{
  const result=await isolatedStep(expression);t.diagnostic(JSON.stringify({case:label,pid:result.pid,timedOut:result.timedOut,watchdogFired:result.watchdogFired,exitCode:result.exitCode,signal:result.signal,overflow:result.overflow}));
  assert.equal(result.timedOut,false,'Invalid step must reject before entering unbounded iteration.');assert.equal(result.overflow,false);assert.equal(result.exitCode,0,result.err);
  assert.equal(JSON.parse(result.out).status,'rejected');
 });
}
for(const [label,expression]of [['huge negative minimum','5,ampliconMin:-1e20'],['negative minimum','5,ampliconMin:-1'],['fractional minimum','5,ampliconMin:1.5'],['unsafe maximum','5,ampliconMax:Number.MAX_SAFE_INTEGER+1'],['negative maximum','5,ampliconMax:-1']]){
 test(`actual primer export rejects ${label} amplicon bound in owned child`,async t=>{
  const result=await isolatedStep(expression);t.diagnostic(JSON.stringify({case:label,pid:result.pid,timedOut:result.timedOut,watchdogFired:result.watchdogFired,exitCode:result.exitCode,signal:result.signal}));
  assert.equal(result.timedOut,false,'Physical loop bounds must reject before iteration.');assert.equal(result.overflow,false);assert.equal(result.exitCode,0,result.err);assert.equal(JSON.parse(result.out).status,'rejected');
 });
}
test('valid positive integer/default/nullish step preserve actual original candidate output',()=>{
 let seed=123456789;const sequence=Array.from({length:300},()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return 'ACGT'[seed>>>30];}).join('');
 const base={sequence,length:12,targets:[{id:'SIMULATED-target',start:50,end:60}],tmMin:0,tmMax:200,gcMin:0,gcMax:1,ampliconMin:30,ampliconMax:90};
 assert.deepEqual(primerCandidates(base),primerCandidates({...base,step:5}));
 assert.deepEqual(primerCandidates({...base,step:null}),primerCandidates(base));
 assert.deepEqual(primerCandidates({...base,ampliconMin:null,ampliconMax:null}),primerCandidates({...base,ampliconMin:70,ampliconMax:180}));
 for(const [step,count]of [[1,123],[2,65],[5,25],[7,20]]){const result=primerCandidates({...base,step});assert.equal(result.length,count);assert.ok(result.length<=500);assert.ok(result.every(pair=>pair.start%step===0));}
});

test('normal owned-child exit is not a validation timeout when close delivery follows the watchdog',async()=>{
 const timers=[];let deliverClose,resolveClosed;const closed=new Promise(resolve=>{resolveClosed=resolve;});
 const pending=isolatedStep('-1',{
  spawnChild(...args){const child=spawn(...args),proxy=new EventEmitter();proxy.pid=child.pid;proxy.stdout=child.stdout;proxy.stderr=child.stderr;proxy.kill=signal=>child.kill(signal);child.on('error',error=>proxy.emit('error',error));child.on('close',(exitCode,signal)=>{deliverClose=()=>proxy.emit('close',exitCode,signal);resolveClosed({exitCode,signal});});return proxy;},
  schedule(callback,delay){const timer={callback,delay};timers.push(timer);return timer;},clearSchedule(timer){if(timer)timer.cleared=true;}
 });
 const actual=await closed;assert.deepEqual(actual,{exitCode:0,signal:null});assert.equal(timers[0].delay,2000);timers[0].callback();deliverClose();const result=await pending;
 assert.equal(result.watchdogFired,true);assert.equal(result.timedOut,false);assert.equal(JSON.parse(result.out).status,'rejected');assert.equal(result.overflow,false);assert.ok(timers.every(timer=>timer.cleared));
});

test('the original two-second watchdog still terminates a live owned child',async()=>{
 const result=await isolatedStep('-1',{spawnChild(executable,_args,options){return spawn(executable,['--eval','while(true){}'],options);}});
 assert.equal(result.watchdogFired,true);assert.equal(result.timedOut,true);assert.ok(result.exitCode!==0||result.signal!==null);assert.equal(result.overflow,false);
});
