import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {AUTOMATIC_CACHE_PROTOCOL} from '../shared/automatic-worker-cache-protocol.js';
import {AUTOMATIC_OUTPUT_PROTOCOL,automaticOutputConstructionWork} from '../shared/automatic-output-construction.js';
import {runAutomaticAnalysis as original} from './helpers/automatic-analysis-original.js';
const url=new URL('../src/automatic-analysis.worker.js',import.meta.url),source=(await readFile(url,'utf8')).replace(/from\s+(['"])(\.\.?\/[^'"]+)\1/g,(_,quote,path)=>'from '+JSON.stringify(new URL(path,url).href));let serial=0;
const input=()=>({owner:'actual-owner',domain:'project',state:{genome:'custom',chrom:'source',start:100,sequence:'GAATTC'+'C'.repeat(54),reference:'GAATTC'+'C'.repeat(54)},settings:{motifs:true,collection:'restriction-v1',orfs:false,guides:false,primers:false}});
// Actual worker entry/algorithm with controlled original zero-delay scheduling.
// This is source protocol proof, NOT a native Worker/source-admission receipt.
async function worker(run){const prior={self:globalThis.self,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout},timers=new Map(),messages=[];let clock=0;
 try{globalThis.setTimeout=(callback,delay,...args)=>{if(delay!==0)return prior.setTimeout(callback,delay,...args);const id=++clock;timers.set(id,()=>callback(...args));return id;};globalThis.clearTimeout=id=>timers.delete(id)||prior.clearTimeout(id);globalThis.self={postMessage:message=>messages.push(message)};await import('data:text/javascript;base64,'+Buffer.from(source+'\n// source offer fixture '+(++serial)).toString('base64'));
  const receive=data=>globalThis.self.onmessage({data}),drain=()=>{let steps=0;while(timers.size){assert.ok(++steps<=10000,'original bounded worker continuations must settle');const [id,callback]=timers.entries().next().value;timers.delete(id);callback();}};await run({receive,drain,messages});
 }finally{timers.clear();if(prior.self===undefined)delete globalThis.self;else globalThis.self=prior.self;globalThis.setTimeout=prior.setTimeout;globalThis.clearTimeout=prior.clearTimeout;}}
const request=(id,nonce)=>({id,key:'original-key-'+id,input:input(),outputAdmission:{protocol:AUTOMATIC_OUTPUT_PROTOCOL,nonce}});

const reset=(f,nonce='cleanup')=>f.receive({type:'automatic-cache-reset',protocol:AUTOMATIC_CACHE_PROTOCOL,nonce});
const enabled=(id,nonce)=>{const task=request(id,nonce);task.outputAdmission.cacheProtocol=AUTOMATIC_CACHE_PROTOCOL;return task;};
function body(f,task){f.receive(task);f.drain();f.receive({type:'automatic-output-grant',protocol:AUTOMATIC_OUTPUT_PROTOCOL,id:task.id,key:task.key,nonce:task.outputAdmission.nonce});f.drain();return f.messages.at(-1).result;}

test('actual cache reset is opt in, idle only and clears original retained entries before ACK',()=>worker(async f=>{reset(f);assert.equal(f.messages.length,0);const task=enabled(1,'task');f.receive(task);f.drain();reset(f,'pending');assert.equal(f.messages.at(-1).type,'automatic-cache-busy');f.receive({type:'automatic-output-reject',protocol:AUTOMATIC_OUTPUT_PROTOCOL,id:task.id,key:task.key,nonce:'task'});f.drain();reset(f);const ack=f.messages.at(-1);assert.equal(ack.type,'automatic-cache-cleared');assert.ok(ack.entries>0&&ack.entries<=12,'output cancellation did NOT itself evict original cache');assert.equal(Object.hasOwn(ack,'result'),false);reset(f,'again');assert.equal(f.messages.at(-1).entries,0);}));

test('original cached science and incremental reuse are preserved until explicit idle reset',()=>worker(async f=>{const expected=new Map(),first=enabled(1,'first'),a=body(f,first);assert.deepEqual(a,original(first.input,expected));const second=enabled(2,'second');second.input.state.sequence=second.input.state.sequence.slice(0,20)+'A'+second.input.state.sequence.slice(21);const b=body(f,second);assert.deepEqual(b,original(second.input,expected));reset(f);assert.ok(f.messages.at(-1).entries>0);const third=enabled(3,'third');third.input=second.input;const c=body(f,third);assert.deepEqual(c,original(third.input,new Map()));}));

test('active cancellation ACK does not masquerade as original cache eviction ACK',()=>worker(async f=>{body(f,enabled(1,'ready'));const task=enabled(2,'running');task.input.state.sequence='GAATTC'.repeat(2000);task.input.state.reference=task.input.state.sequence;f.receive(task);reset(f,'while-active');assert.equal(f.messages.at(-1).type,'automatic-cache-busy');f.receive({type:'cancel',id:task.id,nonce:'running'});f.drain();assert.equal(f.messages.at(-1).type,'automatic-output-discarded');reset(f,'after-cancel');assert.equal(f.messages.at(-1).type,'automatic-cache-cleared');assert.ok(f.messages.at(-1).entries>0,'previous committed original cache survives cancelled work');}));
