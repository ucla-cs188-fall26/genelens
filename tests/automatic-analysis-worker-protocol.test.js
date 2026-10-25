import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createLatestOnlyController} from '../shared/latest-only-controller.js';
import {runAutomaticAnalysis} from './helpers/automatic-analysis-original.js';
const originalWorker=await readFile(new URL('../src/automatic-analysis.worker.js',import.meta.url),'utf8');
const workerSource=originalWorker.replace(/from\s+(['"])(\.\.?\/[^'"]+)\1/g,(_match,quote,path)=>'from '+quote+new URL(path,new URL('../src/automatic-analysis.worker.js',import.meta.url)).href+quote);
const input=sequence=>({owner:'actor:workspace',domain:'project',state:{genome:'custom',chrom:'construct',start:0,sequence,reference:sequence,sourceVersion:'fixture-v1'},settings:{motifs:true,collection:'restriction-v1',orfs:false,guides:false,primers:false,suppressTranscriptLayer:true}});

test('actual worker retires inside genomic primer pair work before publishing exact newest result',()=>fixture(async f=>{
 const make=length=>({...input('ACGT'.repeat(2500)),range:{start:5000,end:5050},settings:{motifs:false,orfs:false,guides:false,primers:true,primerTemplate:'genomic',primerLength:length,suppressTranscriptLayer:true}});
 const shown=[],queue=createLatestOnlyController({send:task=>f.receive(task),cancel:task=>f.receive({type:'cancel',id:task.id}),publish:value=>shown.push(value)});f.setQueue(queue);queue.submit({key:'old-genomic-primer',input:make(15)});
 for(let i=0;i<30&&f.timers.size&&!f.receipts.some(row=>row.phase==='genomic-primer-pair');i++)await f.step();
 assert.ok(f.receipts.some(row=>row.phase==='genomic-primer-pair'),'actual internal primer scan suspended, not merely sequence summary');assert.equal(f.messages.length,0);
 queue.submit({key:'new-genomic-primer',input:make(16)});await f.drain();assert.equal(f.messages.filter(row=>row.id===1&&row.cancelled===true).length,1);assert.equal(f.messages.some(row=>row.id===1&&row.result),false);assert.equal(shown.length,1);assert.deepEqual(shown[0].result,runAutomaticAnalysis(make(16)));queue.dispose();
},{trace:true}));

test('actual worker cancels inside ORF protein translation and only publishes exact newest result',()=>fixture(async f=>{
 const make=cap=>({...input('ATG'.repeat(1000)+'TAA'),settings:{motifs:false,orfs:true,orfMinLength:3,orfConfig:{cap},guides:false,primers:false,suppressTranscriptLayer:true}});
 const shown=[],queue=createLatestOnlyController({send:task=>f.receive(task),cancel:task=>f.receive({type:'cancel',id:task.id}),publish:value=>shown.push(value)});f.setQueue(queue);
 queue.submit({key:'old-orf',input:make(2)});
 for(let i=0;i<30&&!f.receipts.some(row=>row.phase==='orf-translate');i++)await f.step();
 assert.ok(f.receipts.some(row=>row.phase==='orf-translate'),'actual internal translation suspended, not merely initial summary');assert.equal(f.messages.length,0);
 queue.submit({key:'new-orf',input:make(1)});await f.drain();
 assert.equal(f.messages.filter(row=>row.id===1&&row.cancelled===true).length,1);assert.equal(f.messages.some(row=>row.id===1&&row.result),false);assert.equal(shown.length,1);assert.deepEqual(shown[0].result,runAutomaticAnalysis(make(1)));queue.dispose();
},{trace:true}));
async function fixture(run,{trace=false}={}){
 const prior={self:globalThis.self,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout},timers=new Map(),messages=[],jobs=[];let serial=0,queue;
 const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
 const receive=data=>{const job=globalThis.self.onmessage({data});if(job?.then){job.catch(()=>{});jobs.push(job);}return job;};
 try{
  globalThis.setTimeout=(callback,delay,...args)=>{if(delay!==0)return prior.setTimeout(callback,delay,...args);const id=++serial;timers.set(id,()=>callback(...args));return id;};globalThis.clearTimeout=id=>timers.delete(id)||prior.clearTimeout(id);
  const receipts=[];
  globalThis.self={receipts,postMessage:value=>{messages.push(value);queue?.complete(value);}};
  // Observe real yielded receipts without substituting science or the entry's
  // scheduling/cancellation behavior. All original fixtures remain unwrapped.
  const observed=trace?workerSource.replace('import { runAutomaticAnalysisWork }','import { runAutomaticAnalysisWork as actualWork }')+'\nfunction* runAutomaticAnalysisWork(...args){const work=actualWork(...args);try{while(true){const step=work.next();if(step.done)return step.value;self.receipts.push(step.value);yield step.value;}}finally{work.return();}}':workerSource;
  await import('data:text/javascript;base64,'+Buffer.from(observed+'\n// instance '+Math.random()).toString('base64'));
  await run({messages,timers,receipts,receive,flush,setQueue:value=>queue=value,async step(){const entry=timers.entries().next().value;assert.ok(entry,'real worker scheduled an owned macrotask');timers.delete(entry[0]);entry[1]();await flush();},async drain(){for(let i=0;i<1000;i++){await flush();if(!timers.size)return;const [id,callback]=timers.entries().next().value;timers.delete(id);callback();}assert.fail('Worker fixture macrotask bound exceeded');}});
 }finally{
  try{receive({type:'cancel',id:1});receive({type:'cancel',id:2});for(let i=0;i<1000&&timers.size;i++){const [id,callback]=timers.entries().next().value;timers.delete(id);callback();await flush();}await Promise.allSettled(jobs);assert.equal(timers.size,0,'all owned scheduled continuations retired');}
  finally{if(prior.self===undefined)delete globalThis.self;else globalThis.self=prior.self;globalThis.setTimeout=prior.setTimeout;globalThis.clearTimeout=prior.clearTimeout;}
 }
}
test('actual worker entry holds old motif work at real macrotask and matching cancel ACK releases newest controller request',()=>fixture(async f=>{
 const sent=[],cancelled=[],shown=[],queue=createLatestOnlyController({send:task=>{sent.push(task);f.receive(task);},cancel:task=>{cancelled.push(task.id);f.receive({type:'cancel',id:task.id});},publish:value=>shown.push(value)});f.setQueue(queue);
 queue.submit({key:'old',input:input('GAATTCACGT'.repeat(3000))});await f.flush();assert.ok(f.timers.size>0,'original production worker must actually yield rather than finish synchronously');assert.equal(f.messages.length,0);queue.submit({key:'new',input:input('GAATTCACGT')});assert.deepEqual(cancelled,[1]);assert.equal(sent.length,1,'active slot retained until actual cancellation ACK');
 await f.drain();assert.deepEqual(sent.map(task=>task.key),['old','new']);assert.equal(f.messages.filter(message=>message.id===1&&message.cancelled===true).length,1);assert.equal(f.messages.some(message=>message.id===1&&message.result),false);assert.equal(shown.length,1);assert.equal(shown[0].key,'new');assert.deepEqual(shown[0].result,runAutomaticAnalysis(input('GAATTCACGT'),new Map()));assert.equal(queue.snapshot().active,null);queue.dispose();
}));
test('optional controller cancellation is one-shot and stale ACK cannot release a different active request',()=>{
 const sent=[],cancelled=[],shown=[],queue=createLatestOnlyController({send:task=>sent.push(task),cancel:task=>cancelled.push(task.id),publish:value=>shown.push(value)});
 queue.submit({key:'a'});queue.submit({key:'b'});queue.submit({key:'c'});queue.invalidate();queue.submit({key:'d'});assert.deepEqual(cancelled,[1]);assert.equal(queue.complete({id:999,cancelled:true}),false);assert.equal(sent.length,1);queue.complete({id:1,key:'a',cancelled:true});assert.equal(sent.length,2);assert.equal(sent[1].key,'d');assert.equal(shown.length,0);assert.equal(queue.complete({id:1,cancelled:true}),false);queue.complete({id:4,key:'d',result:'current'});assert.deepEqual(shown,[{id:4,key:'d',result:'current'}]);queue.dispose();
});

test('actual worker ignores idle/stale cancellation and emits one matching cancellation ACK for duplicate cancels',()=>fixture(async f=>{
 f.receive({type:'cancel',id:99});await f.flush();assert.deepEqual(f.messages,[],'unknown idle cancel is not a run or scientific error');
 f.receive({id:1,key:'current',input:input('GAATTCACGT'.repeat(3000))});await f.flush();assert.ok(f.timers.size>0);f.receive({type:'cancel',id:99});await f.flush();assert.deepEqual(f.messages,[]);f.receive({type:'cancel',id:1});f.receive({type:'cancel',id:1});await f.drain();assert.deepEqual(f.messages,[{id:1,key:'current',cancelled:true}]);
}));
test('actual worker cancels transcript-primer computation after initial summary and then publishes exact newest science',()=>fixture(async f=>{
 const make=length=>({owner:'actor:workspace',domain:'project',state:{genome:'custom',chrom:'construct',start:0,sequence:'ACGT'.repeat(40),reference:'ACGT'.repeat(40)},transcript:{id:'tx',strand:'-',exons:[{start:0,end:60},{start:90,end:160}]},range:{start:45,end:95},settings:{motifs:false,orfs:false,guides:false,primers:true,primerTemplate:'transcript',primerLength:length,layers:{transcripts:{paused:true}}}});
 const shown=[],queue=createLatestOnlyController({send:task=>f.receive(task),cancel:task=>f.receive({type:'cancel',id:task.id}),publish:value=>shown.push(value)});f.setQueue(queue);
 queue.submit({key:'old-transcript',input:make(15)});await f.flush();assert.ok(f.timers.size>0);await f.step();await f.step();assert.equal(f.messages.length,0,'sequence AND selection summaries have completed but actual primer work must still be interruptible');assert.ok(f.timers.size>0,'actual helper computation yielded an owned continuation');queue.submit({key:'new-transcript',input:make(16)});await f.drain();assert.equal(f.messages.filter(message=>message.id===1&&message.cancelled).length,1);assert.equal(f.messages.some(message=>message.id===1&&message.result),false);assert.equal(shown.length,1);assert.equal(shown[0].id,2);assert.deepEqual(shown[0].result,runAutomaticAnalysis(make(16)));queue.dispose();
}));
test('actual worker cancels guide computation after both short initial summaries and publishes only exact newest guide science',()=>fixture(async f=>{
 const make=cap=>({owner:'actor:workspace',domain:'project',state:{genome:'custom',chrom:'construct',start:0,sequence:'G'.repeat(800),reference:'G'.repeat(800)},range:{start:0,end:800},settings:{motifs:false,orfs:false,guides:true,primers:false,guideConfig:{pam:'NGG',pamSide:'3prime',length:15,cap}}});
 const shown=[],queue=createLatestOnlyController({send:task=>f.receive(task),cancel:task=>f.receive({type:'cancel',id:task.id}),publish:value=>shown.push(value)});f.setQueue(queue);queue.submit({key:'old-guide',input:make(1)});await f.flush();assert.ok(f.timers.size>0);await f.step();await f.step();assert.equal(f.messages.length,0,'both sequence and selection summaries ended: actual guide computation must still yield');assert.ok(f.timers.size>0);queue.submit({key:'new-guide',input:make(2)});await f.drain();assert.equal(f.messages.filter(message=>message.id===1&&message.cancelled).length,1);assert.equal(f.messages.some(message=>message.id===1&&message.result),false);assert.equal(shown.length,1);assert.equal(shown[0].id,2);assert.deepEqual(shown[0].result,runAutomaticAnalysis(make(2)));queue.dispose();
}));
