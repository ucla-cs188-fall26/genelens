import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createLatestOnlyController} from '../shared/latest-only-controller.js';
import {runAutomaticAnalysis as original} from './helpers/automatic-analysis-original.js';

const workerURL=new URL('../src/automatic-analysis.worker.js',import.meta.url);
const entry=(await readFile(workerURL,'utf8')).replace(/from\s+(['"])(\.\.?\/[^'"]+)\1/g,(_,quote,path)=>'from '+JSON.stringify(new URL(path,workerURL).href));
const traced=entry.replace('import { runAutomaticAnalysisWork }','import { runAutomaticAnalysisWork as actualWork }')+'\nfunction* runAutomaticAnalysisWork(...args){const work=actualWork(...args);try{while(true){const step=work.next();if(step.done)return step.value;self.receipts.push(step.value);yield step.value;}}finally{work.return();}}';
function input(version){const sequence='ATG'.repeat(1500)+'TAA',tx={id:'tx',version,strand:'+',geneticCode:1,cdsStart:0,cdsEnd:sequence.length,exons:[{start:0,end:sequence.length}]};return {owner:'actor:workspace',domain:'project',state:{genome:'custom',chrom:'construct',start:0,sequence,reference:sequence},transcript:tx,transcripts:[tx],settings:{motifs:false,orfs:false,guides:false,primers:false}};}

test('actual worker cancellation during transcript membership suspends old task and publishes only exact newest science',async()=>{
 const prior={self:globalThis.self,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout},timers=new Map(),messages=[],receipts=[],shown=[];let serial=0,queue;
 const receive=data=>globalThis.self.onmessage({data});
 const step=()=>{const next=timers.entries().next().value;assert.ok(next,'actual owned continuation');timers.delete(next[0]);next[1]();};
 try{
  globalThis.setTimeout=(callback,delay,...args)=>{if(delay!==0)return prior.setTimeout(callback,delay,...args);const id=++serial;timers.set(id,()=>callback(...args));return id;};
  globalThis.clearTimeout=id=>timers.delete(id)||prior.clearTimeout(id);
  globalThis.self={receipts,postMessage:message=>{messages.push(message);queue.complete(message);}};
  await import('data:text/javascript;base64,'+Buffer.from(traced).toString('base64'));
  queue=createLatestOnlyController({send:receive,cancel:task=>receive({type:'cancel',id:task.id}),publish:message=>shown.push(message)});
  queue.submit({key:'old',input:input('old')});
  for(let i=0;i<100&&!receipts.some(row=>row.phase==='tx-membership');i++)step();
  assert.ok(receipts.some(row=>row.phase==='tx-membership'),'observed real internal helper receipt, not just summaries');assert.equal(messages.length,0);
  queue.submit({key:'new',input:input('new')});
  for(let i=0;i<1000&&timers.size;i++)step();
  assert.equal(timers.size,0);assert.equal(messages.filter(row=>row.id===1&&row.cancelled).length,1);assert.equal(messages.some(row=>row.id===1&&row.result),false);assert.equal(shown.length,1);assert.deepEqual(shown[0].result,original(input('new')));
 }finally{
  try{
   receive({type:'cancel',id:1});receive({type:'cancel',id:2});
   for(let i=0;i<1000&&timers.size;i++)step();
   queue?.dispose();assert.equal(timers.size,0,'no continuation outlives owned task');
  }finally{
   if(prior.self===undefined)delete globalThis.self;else globalThis.self=prior.self;
   globalThis.setTimeout=prior.setTimeout;globalThis.clearTimeout=prior.clearTimeout;
  }
 }
});
