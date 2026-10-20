/** Trusted outer DATA caller. No CLI/default authority or universal cleanup proof. */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
let claimed=false;
export const UPFRONT=Object.freeze({total:5831651,secondary:3603417});
export const SUPERVISED_UPFRONT=Object.freeze({total:17209238,secondary:13125481});
const hash=raw=>crypto.createHash('sha256').update(raw).digest('hex');
const own=s=>['dev','ino','mode','size','mtimeNs','ctimeNs','birthtimeNs'].map(k=>s[k]);
const equal=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
function ordinary(s,directory){if(s.isSymbolicLink()||!(directory?s.isDirectory():s.isFile()))throw Error('Ordinary caller file/directory required');}
function pin(value,maximum){if(!value||Object.keys(value).length!==2||!Object.hasOwn(value,'bytes')||!Object.hasOwn(value,'sha256')||!Number.isSafeInteger(value.bytes)||value.bytes<1||value.bytes>maximum||typeof value.sha256!=='string'||!/^[a-f0-9]{64}$/.test(value.sha256))throw Error('Exact bounded pin');}
function fixedPath(value){if(typeof value!=='string'||value.length>512||!path.isAbsolute(value)||value.includes('\0')||value.replaceAll('\\','/').split('/').includes('..'))throw Error('Fixed bounded absolute caller path');return value;}
async function readPinned(filename,expected,maximum,{retain=true,check=()=>{}}={}){
 check();
 fixedPath(filename);pin(expected,maximum);
 const ancestors=[];let cursor=path.dirname(filename);
 for(let depth=0;;depth++){
  if(depth>=32)throw Error('Caller ancestor bound');check();const info=await fs.lstat(cursor,{bigint:true});check();ordinary(info,true);ancestors.push([cursor,own(info)]);const parent=path.dirname(cursor);if(parent===cursor)break;cursor=parent;
 }
 check();const before=await fs.lstat(filename,{bigint:true});check();ordinary(before,false);if(before.size!==BigInt(expected.bytes))throw Error('Pinned caller length');
 const buffer=Buffer.alloc(maximum+1);let handle;
 try{
  check();handle=await fs.open(filename,'r');check();const opened=await handle.stat({bigint:true});check();ordinary(opened,false);
  for(const key of ['dev','ino','size','mtimeNs','birthtimeNs'])if(opened[key]!==before[key])throw Error('Caller path/FD mismatch');
  check();const {bytesRead}=await handle.read(buffer,0,expected.bytes+1,0);check();if(bytesRead!==expected.bytes)throw Error('Short/extra caller read');
  const view=buffer.subarray(0,bytesRead);if(hash(view)!==expected.sha256)throw Error('Caller SHA mismatch');
  check();const after=await fs.lstat(filename,{bigint:true});check();const ended=await handle.stat({bigint:true});check();ordinary(after,false);ordinary(ended,false);
  if(!equal(own(before),own(after))||!equal(own(opened),own(ended)))throw Error('Caller file changed');
  for(const [ancestor,identity] of ancestors){check();const info=await fs.lstat(ancestor,{bigint:true});check();ordinary(info,true);if(!equal(own(info),identity))throw Error('Caller ancestor changed');}
  return retain?Buffer.from(view):null;
 }finally{await handle?.close();}
}
/** Strict Windows command rendering; no shell. Trusted caller source must be pinned externally. */
export function quoteArgument(value){return '"'+value.replace(/(\\*)"/g,'$1$1\\"').replace(/(\\+)$/,'$1$1')+'"';}
export function captureBoundedStream(stream,cap,onFailure){
 if(!Number.isSafeInteger(cap)||cap<1||cap>8192||typeof onFailure!=='function')throw Error('Fixed stream bound');
 const destination=Buffer.alloc(cap+1);let used=0,requests=0,failed=false;
 const read=()=>{
  try{while(!failed){
   if(++requests>2*(cap+1)){failed=true;onFailure('STREAM_REQUEST_LIMIT');return;}
   const chunk=stream.read(1);if(chunk===null)return;
   if(!Buffer.isBuffer(chunk)||chunk.length!==1||used===cap){failed=true;onFailure('STREAM_LIMIT');return;}
   destination[used++]=chunk[0];
  }}catch{failed=true;onFailure('STREAM_READ_ERROR');}
 };
 stream.on('readable',read);stream.on('error',()=>onFailure('STREAM_ERROR'));
 return ()=>({bytes:used,data:destination.subarray(0,used),requests});
}
export function runOwnedPrefix(options){
 if(claimed)throw Error('One caller attempt only');claimed=true;
 if(typeof options.externalOwner?.admit!=='function'||typeof options.externalOwner?.onSpawn!=='function'||options.externalOwner.admit()!==true)throw Error('Explicit trusted external lifecycle owner required');
 const control={expired:false,started:performance.now(),onTimeout:null};
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{control.expired=true;resolve(control.onTimeout?.()??{status:'failed',failure:'PREFLIGHT_DEADLINE',pid:null,terminalObserved:false,childMayBeLive:false,physicalCancellationCertified:false,externalTrust:'EXTERNAL_TRUSTED_CALLER'});},30000);
  runAttempt(options,control).then(value=>{if(!control.expired){clearTimeout(timer);resolve(value);}},error=>{if(!control.expired){clearTimeout(timer);reject(error);}});
 });
}
async function runAttempt({pythonExecutable,interpreterPin,prefixPath,prefixPin,planPath,planPin,expectedPlanSha256,externalOwner,deadlineMs=30000},control){
 const check=()=>{if(control.expired)throw Error('Caller deadline retired');};
 // Full fixed source/command/channel pool is an externally trusted prepayment,
 // NOT an in-child ledger or a claim about opaque Node startup allocations.
 if(deadlineMs!==30000)throw Error('Fixed total deadline');
 pin(prefixPin,8192);pin(interpreterPin,1048576);pin(planPin,16384);
 if(expectedPlanSha256!==planPin.sha256)throw Error('Explicit prepared plan SHA required');
 const prefix=await readPinned(prefixPath,prefixPin,8192,{check}),rawPlan=await readPinned(planPath,planPin,16384,{check});
 if(prefix.some(byte=>byte>127)||rawPlan.some(byte=>byte>127))throw Error('ASCII prefix/plan only');
 const planText=rawPlan.toString('ascii'),plan=JSON.parse(planText);
 if(JSON.stringify(plan)!==planText)throw Error('Exact compact unique-key plan');
 pin(plan.contract?.prefixPin,8192);pin(plan.contract?.interpreterPin,1048576);
 const maximum=plan.contract.schema==='biolens-trusted-prefix-contract/2'?SUPERVISED_UPFRONT:UPFRONT;
 if(plan.schema!=='biolens-trusted-prefix-plan/1'||plan.contract.prefixPin.bytes!==prefixPin.bytes||plan.contract.prefixPin.sha256!==prefixPin.sha256||plan.contract.interpreterPin.bytes!==interpreterPin.bytes||plan.contract.interpreterPin.sha256!==interpreterPin.sha256||plan.prepayment?.used!==maximum.total||plan.prepayment?.secondaryUsed!==maximum.secondary)throw Error('Trusted plan contract mismatch');
 fixedPath(plan.sourceRoot);await readPinned(pythonExecutable,interpreterPin,1048576,{retain:false,check});check();
 const code=prefix.toString('ascii'),quoted=quoteArgument(code);
 if(quoted.length+pythonExecutable.length+32>24000)throw Error('Bounded quoted command');
 const frame=Buffer.alloc(4+rawPlan.length+32);frame.writeUInt32BE(rawPlan.length);rawPlan.copy(frame,4);Buffer.from(planPin.sha256,'hex').copy(frame,4+rawPlan.length);
 const frameCopy=Buffer.from(frame),environment={...process.env};
 for(const key of Object.keys(environment))if(/^PYTHON/i.test(key))delete environment[key];
 const started=control.started;let child;
 return await new Promise((resolve,reject)=>{
  let settled=false,failure=null;
  let terminal;
  const finish=(code,observed=true)=>{if(settled)return terminal;settled=true;terminal={status:code===0&&!failure?'complete':'failed',exitCode:code,failure,pid:child?.pid??null,elapsedMs:performance.now()-started,killAttempted:false,terminalObserved:observed,childMayBeLive:!observed&&!!child?.pid,cleanupUncertain:!observed,physicalCancellationCertified:false,externalTrust:'EXTERNAL_TRUSTED_CALLER',planSha256:planPin.sha256,stdout:stdout?.(),stderr:stderr?.()};resolve(terminal);return terminal;};
  const fail=reason=>{failure??=reason;};
  let stdout,stderr;
  control.onTimeout=()=>{fail('DEADLINE');child?.stdin.destroy();child?.stdout.destroy();child?.stderr.destroy();child?.unref();return finish(null,false);};
  check();
  try{child=spawn(pythonExecutable,['-I','-B','-c',process.platform==='win32'?quoted:code],{argv0:process.platform==='win32'?'"'+pythonExecutable+'"':pythonExecutable,cwd:plan.sourceRoot,env:environment,windowsHide:true,windowsVerbatimArguments:process.platform==='win32',stdio:['pipe','pipe','pipe']});}
  catch(error){reject(error);return;}
  stdout=captureBoundedStream(child.stdout,4096,fail);stderr=captureBoundedStream(child.stderr,8192,fail);
  child.once('spawn',()=>{Promise.resolve().then(()=>{check();return externalOwner.onSpawn(child.pid);}).then(()=>{check();if(!settled&&!failure)child.stdin.end(frameCopy);}).catch(()=>{fail('OWNER_OBSERVATION_ERROR');child.stdin.destroy();});});
  child.once('error',()=>{fail('SPAWN_ERROR');finish(null,false);});child.once('close',code=>finish(code));
  child.stdin.on('error',()=>fail('STDIN_ERROR'));
 });
}
