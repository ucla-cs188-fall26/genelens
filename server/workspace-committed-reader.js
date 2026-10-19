import path from 'node:path';
import {createHash} from 'node:crypto';
import {readLimits,inspectJSONBytes,strictJSONText} from './workspace-json-bytes.js';

const unavailable=reason=>({status:'unavailable',reason});
const samePath=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
/** Bounded observation only. No save, live DB fallback or full-head cache. */
export function createCommittedWorkspaceReader({io,leases,getDescriptor,limits:overrides={},runtime={}}){
  const limits=readLimits(overrides),now=runtime.now||Date.now,setTimer=runtime.setTimer||setTimeout,clearTimer=runtime.clearTimer||clearTimeout,yieldTurn=runtime.yieldTurn||(()=>new Promise(resolve=>setImmediate(resolve)));
  let active=0,cleanupFailures=0;const waiting=[],uncertainHandles=new Map();
  function read(id,{signal,isCurrent=()=>true}={}){
    return new Promise(resolve=>{
      const request={id,isCurrent,deadline:now()+limits.deadlineMs,resolve,settled:false,active:false,aborted:false};
      const settle=result=>{if(request.settled)return;request.settled=true;clearTimer(request.timer);signal?.removeEventListener('abort',abort);resolve(result);};
      const abort=()=>{request.aborted=true;const index=waiting.indexOf(request);if(index>=0)waiting.splice(index,1);settle(unavailable(signal?.aborted?'aborted':'deadline'));};
      request.settle=settle;request.timer=setTimer(abort,limits.deadlineMs);signal?.addEventListener('abort',abort,{once:true});
      if(signal?.aborted){abort();return;}
      if(active<limits.maxActive)start(request);else if(waiting.length<limits.maxWaiting)waiting.push(request);else settle(unavailable('busy'));
    });
  }
  const current=request=>!request.aborted&&!request.settled&&now()<request.deadline&&request.isCurrent();
  async function attempt(request,descriptor){
    let handle,lease;
    try{
      if(!current(request))return unavailable('aborted');
      if(!['shard','legacy-range'].includes(descriptor.kind)||!Number.isSafeInteger(descriptor.offset)||descriptor.offset<0||!Number.isSafeInteger(descriptor.offset+descriptor.length))return unavailable('source');
      if(!Number.isSafeInteger(descriptor.length)||descriptor.length<1||descriptor.length>limits.maxBytes)return unavailable('budget');
      const stat=await io.lstat(descriptor.path);if(!stat.isFile()||stat.isSymbolicLink?.())return unavailable('source');
      if(!current(request))return unavailable('aborted');
      const actual=await io.realpath(descriptor.path);if(!samePath(path.resolve(actual),path.resolve(descriptor.path)))return unavailable('source');
      if(!current(request))return unavailable('aborted');
      lease=leases?.reserve(descriptor.path);
      if(leases&&!lease)return unavailable('blocked');
      try{handle=await io.open(descriptor.path,'r');}catch(error){lease?.failedOpen();throw error;}
      if(lease){await lease.attach(handle);if(lease.invalidated)return unavailable('race');}
      const opened=await handle.stat();
      if(!opened.isFile()||opened.dev!==stat.dev||opened.ino!==stat.ino||descriptor.offset+descriptor.length>opened.size||descriptor.kind==='shard'&&opened.size!==descriptor.length)return unavailable('race');
      if(!current(request))return unavailable('aborted');
      const bytes=Buffer.allocUnsafe(descriptor.length),hash=createHash('sha256'),decoder=new TextDecoder('utf-8',{fatal:true});let offset=0;
      while(offset<bytes.length){
        if(!current(request))return unavailable('aborted');
        const length=Math.min(limits.chunkBytes,bytes.length-offset),result=await handle.read(bytes,offset,length,descriptor.offset+offset);
        if(!result.bytesRead)return unavailable('race');
        const chunk=bytes.subarray(offset,offset+result.bytesRead);hash.update(chunk);decoder.decode(chunk,{stream:true});offset+=result.bytesRead;
      }
      if(!current(request))return unavailable('aborted');
      decoder.decode();const after=await handle.stat(),linked=await io.lstat(descriptor.path);
      if(after.size!==opened.size||after.mtimeMs!==opened.mtimeMs||!linked.isFile()||linked.isSymbolicLink?.()||linked.dev!==opened.dev||linked.ino!==opened.ino)return unavailable('race');
      if(!current(request))return unavailable('aborted');
      if(getDescriptor(request.id)!==descriptor||hash.digest('hex')!==descriptor.digest)return unavailable('race');
      inspectJSONBytes(bytes,{maxDepth:limits.maxDepth,maxNodes:limits.maxNodes});
      const workspace=JSON.parse(strictJSONText(bytes));
      if(workspace?.id!==request.id)return unavailable('source');
      if(!current(request))return unavailable('aborted');
      if(getDescriptor(request.id)!==descriptor)return unavailable('race');
      return {status:'ready',workspace,descriptor};
    }catch{return unavailable(lease?.invalidated?'race':'source');}
    finally{if(handle)try{await (lease?lease.close():handle.close());}catch(error){request.cleanupFailed=true;cleanupFailures++;uncertainHandles.set(request,handle);throw error;}}
  }
  async function execute(request){
    async function waitForWriter(promise){
      let timer;try{await Promise.race([promise,new Promise(resolve=>{timer=setTimer(resolve,Math.max(0,request.deadline-now()));})]);}finally{clearTimer(timer);}
    }
    for(let count=0;count<limits.maxAttempts&&current(request);){
      const descriptor=getDescriptor(request.id);if(!descriptor)return unavailable('absent');
      const blocked=leases?.blocked(descriptor.path);if(blocked){await waitForWriter(blocked);continue;}
      let result=await attempt(request,descriptor);
      if(result.reason==='blocked')continue;
      count++;
      if(result.status==='ready'&&(!current(request)||getDescriptor(request.id)!==descriptor))result=unavailable('race');
      if(result.reason!=='race')return result;
      if(count<limits.maxAttempts&&current(request))await yieldTurn();
    }
    return unavailable(request.aborted||now()>=request.deadline?'deadline':'race');
  }
  function start(request){
    active++;request.active=true;
    execute(request).then(request.settle,()=>request.settle(unavailable('source'))).finally(()=>{if(request.cleanupFailed)return;active--;request.active=false;while(active<limits.maxActive&&waiting.length){const next=waiting.shift();if(!next.settled)start(next);}});
  }
  return {read,stats:()=>Object.freeze({active,waiting:waiting.length,cleanupFailures})};
}
