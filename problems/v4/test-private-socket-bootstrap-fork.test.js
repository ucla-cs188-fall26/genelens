// EXPLICIT root-run prototype fixture; outside default npm test discovery.
// Actual server/fork, no browser, provider submission or original reset proof.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import http from 'node:http';
import {STOP_SCHEMA} from './private-socket-stop-protocol.js';
import {retainedFixture} from './private-socket-fixture-retention.js';
const directory=path.dirname(fileURLToPath(import.meta.url)),repository=path.resolve(directory,'../..');
const bootstrap=path.join(directory,'private-socket-server-bootstrap.js');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
async function bounded(promise,ms,label){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),ms);})]);}finally{clearTimeout(timer);}}
function admit(stderr,exit){
 assert.equal(exit.code,0,'Only graceful actual exit0 may be admitted');assert.equal(exit.signal,null);
 const lines=stderr.toString('utf8').split(/\r?\n/).filter(line=>line.startsWith('[biolens-socket-lifecycle]')).map(line=>JSON.parse(line.slice('[biolens-socket-lifecycle]'.length)));
 assert.ok(lines.length>1&&lines.length<=2050);assert.ok(lines.every(row=>row.schema==='biolens-server-socket-lifecycle/1'&&row.diagnosticOnly===true&&row.strictAcceptance===false));
 const summaries=lines.filter(row=>row.kind==='summary');assert.equal(summaries.length,1);const summary=summaries[0];assert.equal(lines.at(-1),summary);
 assert.equal(lines.some(row=>row.kind==='invalid'),false);const events=lines.filter(row=>row.kind==='event');assert.equal(events.length,summary.records);assert.ok(events.length<=2048);
 let elapsed=0;events.forEach((row,index)=>{assert.equal(row.sequence,index+1);assert.ok(Number.isFinite(row.elapsedMs)&&row.elapsedMs>=elapsed);elapsed=row.elapsedMs;});
 assert.equal(summary.captureComplete,true);assert.equal(summary.accepted,false);assert.equal(summary.deliveryConfirmed,false);assert.equal(summary.sinkFailed,false);assert.equal(summary.overflow,false);assert.equal(summary.droppedRecords,0);assert.deepEqual(summary.reasons,[]);assert.equal(summary.remainingSockets,0);assert.equal(summary.remainingRequests,0);
 const ingress=events.filter(row=>row.event==='request-ingress');assert.equal(ingress.length,1);assert.equal(ingress[0].method,'GET');assert.equal(ingress[0].routeClass,'health');
 assert.equal(summary.requestsObserved,1);assert.equal(summary.socketsObserved,1);
 for(const name of ['request-close','response-finish','response-close','socket-close'])assert.equal(events.filter(row=>row.event===name).length,1);
 return {records:events.length,captureComplete:true,deliveryConfirmed:false,accepted:false};
}
async function fixture(){
 const root=process.env.BIOLENS_BOOTSTRAP_TEST_ROOT;
 assert.ok(root&&path.isAbsolute(root),'Root must explicitly provide an existing absolute fresh test-root directory');assert.equal((await stat(root)).isDirectory(),true);
 const owned=await mkdtemp(path.join(root,'private-socket-')),data=path.join(owned,'data'),temp=path.join(owned,'temp');await mkdir(data);await mkdir(temp);
 const nonce=randomBytes(32).toString('hex'),env={...process.env};
 for(const name of Object.keys(env))if(name.startsWith('BIOLENS_')||name.startsWith('VITE_'))delete env[name];
 Object.assign(env,{HOST:'127.0.0.1',PORT:'0',BIOLENS_DATA:data,TEMP:temp,TMP:temp,BIOLENS_SERVER_SOCKET_DIAGNOSTIC:'1',BIOLENS_PRIVATE_STOP_NONCE:nonce,BIOLENS_PRIVATE_STOP_PARENT_PID:String(process.pid)});
 const child=fork(bootstrap,[],{cwd:repository,env,stdio:['ignore','pipe','pipe','ipc'],windowsHide:true});
 const chunks={stdout:[],stderr:[]},sizes={stdout:0,stderr:0},messages=[];let captureFailure=null,installedResolve,listeningResolve,observedExit=null,observedEOF=false,stage='starting';
 const installed=new Promise(resolve=>installedResolve=resolve),listening=new Promise(resolve=>listeningResolve=resolve);
 for(const [name,max]of [['stdout',65536],['stderr',2097152]])child[name].on('data',chunk=>{sizes[name]+=chunk.length;if(sizes[name]>max){captureFailure=Error('Owned log byte cap exceeded');child.kill();return;}chunks[name].push(chunk);if(name==='stdout'){const match=Buffer.concat(chunks.stdout).toString('utf8').match(/BioLens server listening on http:\/\/127\.0\.0\.1:(\d+)/);if(match)listeningResolve(Number(match[1]));}});
 child.on('message',message=>{if(messages.length>=4){captureFailure=Error('Owned IPC record cap exceeded');child.kill();return;}messages.push(message);if(message?.schema===STOP_SCHEMA&&message.event==='INSTALLED')installedResolve(message);});
 const exited=new Promise(resolve=>child.once('exit',(code,signal)=>{observedExit={code,signal};resolve(observedExit);})),closed=new Promise(resolve=>child.once('close',()=>{observedEOF=true;resolve();}));
 const spawnError=new Promise((_,reject)=>child.once('error',()=>reject(Error('Owned fork failed'))));
 async function ready(){return bounded(Promise.race([Promise.all([installed,listening]),spawnError,exited.then(()=>{throw Error('Owned fork exited before readiness');})]),10000,'Owned startup10s exceeded');}
 const send=message=>new Promise((resolve,reject)=>{if(!child.connected)return reject(Error('Owned IPC unavailable'));child.send(message,error=>error?reject(Error('Owned IPC send failed')):resolve());});
 async function collect(){const exit=await bounded(exited,10000,'Existing shutdown10s exceeded');await bounded(closed,2000,'Owned pipeEOF2s exceeded');if(captureFailure)throw captureFailure;const stdout=Buffer.concat(chunks.stdout),stderr=Buffer.concat(chunks.stderr);assert.equal(stdout.includes(nonce),false);assert.equal(stderr.includes(nonce),false);await writeFile(path.join(owned,'stdout.log'),stdout);await writeFile(path.join(owned,'stderr.log'),stderr);return {exit,stdout,stderr};}
 async function cleanup(){if(child.exitCode===null&&child.signalCode===null)child.kill();await bounded(closed,3000,'Owned cleanup3s exceeded');}
 async function retain({failed=false,cleanupFailed=false}={}){const result=retainedFixture({stdout:Buffer.concat(chunks.stdout),stderr:Buffer.concat(chunks.stderr),nonce,stage,exit:observedExit,eof:observedEOF,partial:!!captureFailure||!observedEOF,failed,cleanupFailed});const writes=await Promise.allSettled([writeFile(path.join(owned,'stdout-retained.log'),result.logs.stdout.bytes),writeFile(path.join(owned,'stderr-retained.log'),result.logs.stderr.bytes),writeFile(path.join(owned,'retention.json'),JSON.stringify(result.receipt,null,2))]);if(writes.some(item=>item.status==='rejected'))throw Error('Owned failure retention incomplete');}
 return {child,owned,nonce,messages,ready,send,collect,cleanup,retain,stage:value=>stage=value};
}
function health(port){return new Promise((resolve,reject)=>{const req=http.get({host:'127.0.0.1',port,path:'/api/health',agent:false},res=>{let bytes=0;res.on('data',chunk=>{bytes+=chunk.length;if(bytes>4096)req.destroy(Error('Health body bound'));});res.on('end',()=>resolve(res.statusCode));res.on('error',()=>reject(Error('Owned health response failed')));});req.on('error',()=>reject(Error('Owned health read failed')));req.setTimeout(2000,()=>req.destroy(Error('Owned health timeout')));});}
test('actual fork private STOP closes actual server and retains complete independently hashed socket evidence',{timeout:26000},async()=>{
 const f=await fixture();let originalError;try{
  const [installed,port]=await f.ready();f.stage('ready');assert.equal(installed.pid,f.child.pid);assert.ok(Number.isInteger(port)&&port>0);
  await f.send({schema:STOP_SCHEMA,command:'INVALID',nonce:f.nonce});f.stage('health');assert.equal(await health(port),200);
  f.stage('stopping');await f.send({schema:STOP_SCHEMA,command:'STOP',nonce:f.nonce});f.stage('collecting');const result=await f.collect(),admission=admit(result.stderr,result.exit);
  assert.equal(f.messages.filter(row=>row.event==='REJECTED').length,1);assert.equal(f.messages.filter(row=>row.event==='STOPPING').length,1);
  await writeFile(path.join(f.owned,'receipt.json'),JSON.stringify({schema:'biolens-private-bootstrap-fixture/1',diagnosticOnly:true,strictAcceptance:false,childPid:f.child.pid,exit:result.exit,pipeEOF:true,stdout:{bytes:result.stdout.length,sha256:digest(result.stdout)},stderr:{bytes:result.stderr.length,sha256:digest(result.stderr)},admission},null,2));f.stage('admitted');
 }catch(error){originalError=error;throw error;}finally{let cleanupError;try{await f.cleanup();}catch(error){cleanupError=error;}try{await f.retain({failed:!!originalError||!!cleanupError,cleanupFailed:!!cleanupError});}catch(error){if(!originalError)throw error;}if(cleanupError&&!originalError)throw cleanupError;}
});
test('actual killed owned child never qualifies as graceful diagnostic completion',{timeout:16000},async()=>{
 const f=await fixture();let originalError;try{const [installed]=await f.ready();assert.equal(installed.pid,f.child.pid);f.stage('killed');f.child.kill('SIGKILL');const result=await f.collect();assert.ok(result.exit.code!==0||result.exit.signal!==null,'Forced termination cannot substitute for exit0');assert.throws(()=>admit(result.stderr,result.exit));}catch(error){originalError=error;throw error;}finally{let cleanupError;try{await f.cleanup();}catch(error){cleanupError=error;}try{await f.retain({failed:!!originalError||!!cleanupError,cleanupFailed:!!cleanupError});}catch(error){if(!originalError)throw error;}if(cleanupError&&!originalError)throw cleanupError;}
});
