import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import crypto from 'node:crypto';
import path from 'node:path';
import {EventEmitter} from 'node:events';
import {createProviderStartBroker} from '../../server/provider-start-broker.js';
import {installGenomeReferenceRoutes} from '../../server/genome-reference-routes.js';
import {createWorkspaceRequestAccess} from '../../server/workspace-request-access.js';
import {hasDependencyReadContext} from '../../server/dependency-read-context.js';
const text=await readFile(new URL('../../server/genome.js',import.meta.url),'utf8'),ast=parse(text,{sourceType:'module'});
const declaration=name=>{const matches=ast.program.body.map(node=>node.type==='ExportNamedDeclaration'?node.declaration:node).filter(node=>node&&(node.id?.name===name||node.declarations?.some(item=>item.id.name===name)));assert.equal(matches.length,1);return text.slice(matches[0].start,matches[0].end);};
const organisms=Function(declaration('organisms')+';return organisms;')();
export const flush=async()=>{for(let i=0;i<80;i++)await Promise.resolve();};
export function referenceRouteBrokerFixture(){
 let time=10000,serial=0;const timers=new Map(),starts=[],acquisitions=[],requests=[],jobs=[],routes=new Map(),receipts=[],deadlines=[];
 const clock={now:()=>time,setTimer(callback,delay){const id=++serial;timers.set(id,{callback,at:time+delay});return id;},clearTimer:id=>timers.delete(id),
  async advance(ms=0){const target=time+ms;for(let i=0;i<1000;i++){await flush();const next=[...timers].filter(([,t])=>t.at<=target).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];if(!next){time=target;await flush();return;}timers.delete(next[0]);time=next[1].at;next[1].callback();}throw Error('Bounded fake clock failed to drain.');}};
 const broker=createProviderStartBroker({...clock,report:event=>starts.push(event)}),providerBroker={acquire(input,run){acquisitions.push(input);return broker.acquire(input,run);},deferUntil:until=>broker.deferUntil(until)};
 class ReceiptDate extends Date{constructor(...args){super(...(args.length?args:[time]));}static now(){return time;}}
 const deadlineAPI={any:signals=>AbortSignal.any(signals),timeout(delay){assert.equal(delay,20000,'original upstream attempt deadline remains20s');const owner=new AbortController();deadlines.push(owner);return owner.signal;}};
 const pending=[],fetch=async(url,{signal})=>{const record={url,signal};requests.push(record);return {ok:true,status:200,headers:new Headers(),json:()=>new Promise(resolve=>{record.complete=()=>resolve({dna:'NNNN',dataTime:'not-a-sequence-version'});pending.push(record);})};};
 const memory=new Map(),retrievalTimes=new WeakMap(),stats={hits:0,misses:0,upstream:0,cacheWriteFailures:0,cacheWriteDrops:0},cacheWrites={enqueue(key,value){receipts.push({key,value});}};
 // Exact original ucsc/region/genomeId/remember/providerEnvelope/cancel routines;
 // only filesystem/upstream IO and the clock/deadline producer are controlled.
 const code=['providerEnvelope','remember','genomeId','cancelProviderBody','ucsc','region'].map(declaration).join('\n')+'\nreturn {region,ucsc};';
 const actual=Function('hasDependencyReadContext','fs','path','crypto','organisms','memory','retrievalTimes','stats','cacheWrites','providerBroker','dir','fetch','Date','AbortSignal','defaultTracks','trackData',code)(hasDependencyReadContext,
  {readFile:async()=>{throw Object.assign(Error('controlled cache miss'),{code:'ENOENT'});}},path,crypto,organisms,memory,retrievalTimes,stats,cacheWrites,providerBroker,'controlled-no-io',fetch,ReceiptDate,deadlineAPI,async()=>{throw Error('tracks=false must not acquire optional catalog');},async()=>{throw Error('tracks=false must not acquire optional tracks');});
 const token='a'.repeat(64),db={users:{canonical:{id:'canonical'}},sessions:{[token]:{userId:'canonical',expires:Date.now()+60000}}},{session}=createWorkspaceRequestAccess({getDatabase:()=>db});
 installGenomeReferenceRoutes({get:(name,handler)=>routes.set(name,handler)},{...actual,session});
 function get(purpose,patch={}){
  const req=Object.assign(new EventEmitter(),{headers:{cookie:'biolens='+token},query:{genome:'hg38',chrom:'chr1',start:'0',end:'4',tracks:'false',purpose,...patch},params:{}}),res=Object.assign(new EventEmitter(),{writes:[],json(value){this.writes.push(value);this.emit('finish');}});
  const done=routes.get('/api/region')(req,res);done.catch(()=>{});const call={req,res,done,close(){res.emit('close');}};jobs.push(call);return call;
 }
 async function close(){for(const job of jobs)job.close();for(const request of pending)request.complete();await flush();broker.dispose();for(const deadline of deadlines)deadline.abort();await Promise.allSettled(jobs.map(job=>job.done));await flush();assert.equal(broker.stats().tasks,0);assert.equal(broker.stats().active,0);assert.equal(broker.stats().subscribers,0);assert.equal(timers.size,0);}
 return {clock,broker,get,requests,acquisitions,starts,stats,receipts,close};
}
