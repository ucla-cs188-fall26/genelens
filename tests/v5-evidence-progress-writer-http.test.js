import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createEvidenceProgressWriter} from '../server/evidence-progress-writer.js';
import {readEvidenceProgress} from '../shared/evidence-progress-wire.js';

const authority={source:{assembly:'hg38',source:'UCSC',hubUrl:null,catalogId:'ncbiRefSeqCurated',sourceTrack:'ncbiRefSeqCurated',sample:null,snapshotId:null},chrom:'chr1',start:0,end:16,requestedSourceVersion:null};
const origin={start:0,end:16,sourceVersion:'v1',fetchedAt:'controlled-http-root'},root={...origin,depth:0,features:[],returnedRows:0,truncated:false,rowProvenance:[]};
const terminal={id:'ncbiRefSeqCurated',features:[],status:'empty',truncated:false,sourceVersion:'v1',sourceVersions:['v1'],versionStatus:'consistent',retrievals:[origin],completeness:{complete:true,returned:0}};
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});promise.catch(()=>{});return {promise,resolve,reject};}

async function ownedHTTP(t,handler,run){
 const sockets=new Set(),socketClosures=[],clients=new Set(),clientClosures=[],incoming=new Set(),incomingClosures=[],controllers=new Set(),jobs=[],errors=[];let admitted=0;
 const server=http.createServer((req,res)=>{
  admitted++;if(admitted>1){res.destroy(Error('Owned HTTP fixture accepts one request only.'));return;}
  const controller=new AbortController();controllers.add(controller);const close=()=>controller.abort(),aborted=()=>controller.abort();res.once('close',close);req.once('aborted',aborted);
  const job=Promise.resolve().then(()=>handler(req,res,controller.signal)).finally(()=>{controllers.delete(controller);res.removeListener('close',close);req.removeListener('aborted',aborted);});job.catch(error=>errors.push(error));jobs.push(job);
 });
 server.maxConnections=2;server.maxRequestsPerSocket=1;
 server.on('connection',socket=>{sockets.add(socket);const closed=deferred();socketClosures.push(closed.promise);socket.once('close',()=>{sockets.delete(socket);closed.resolve();});});
 const stop=()=>{for(const controller of controllers)controller.abort();for(const request of clients)request.destroy();for(const response of incoming)response.destroy();for(const socket of sockets)socket.destroy();};
 const timedOut=deferred(),cancel=()=>{stop();timedOut.reject(t.signal.reason??Error('Owned HTTP test retired.'));};t.signal.addEventListener('abort',cancel,{once:true});
 try{
  await new Promise((resolve,reject)=>{const error=value=>{server.removeListener('listening',ready);reject(value);},ready=()=>{server.removeListener('error',error);resolve();};server.once('error',error);server.once('listening',ready);server.listen(0,'127.0.0.1');});
  const port=server.address().port;
  const request=callback=>{const req=http.get({host:'127.0.0.1',port,path:'/owned-evidence',agent:false},res=>{incoming.add(res);const closed=deferred();incomingClosures.push(closed.promise);res.once('close',()=>{incoming.delete(res);closed.resolve();});callback(res,req);});clients.add(req);const closed=deferred();clientClosures.push(closed.promise);req.once('close',()=>{clients.delete(req);closed.resolve();});return req;};
  await Promise.race([Promise.resolve().then(()=>run({request,jobs,errors})),timedOut.promise]);
 }finally{
  stop();await Promise.allSettled(jobs);
  if(server.listening)await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  // The server.close callback alone is NOT proof socket close observers ran.
  await Promise.all([...socketClosures,...clientClosures,...incomingClosures]);t.signal.removeEventListener('abort',cancel);
  assert.equal(sockets.size,0,'all OWNED native sockets observed closed');assert.equal(clients.size,0,'all OWNED client requests observed closed');assert.equal(incoming.size,0,'all OWNED client response streams observed closed');assert.equal(controllers.size,0,'all OWNED handler controllers released');
 }
}

test('actual NodeHTTP writable backpressure drains before writer settlement and exact terminal EOF', {timeout:10000},async t=>{
 const trace=[],handlerDone=deferred();let local;
 await ownedHTTP(t,async(_req,res,signal)=>{
  const original=res.write;res.write=function(...args){const accepted=Reflect.apply(original,this,args);trace.push(accepted?'write:true':'write:false');return accepted;};const drain=()=>trace.push('native-drain');res.on('drain',drain);
  try{const writer=createEvidenceProgressWriter(res,{signal,streamId:'real-http-complete'});await writer.page({authority,page:{...root,note:'x'.repeat(512*1024)}});trace.push('page-settled');await writer.complete(terminal);local=writer.snapshot();handlerDone.resolve();}
  catch(error){handlerDone.reject(error);throw error;}finally{res.removeListener('drain',drain);}
 },async({request,jobs,errors})=>{
  const received=deferred();request(res=>{let bytes=0;const chunks=[];res.on('error',received.reject);res.on('data',chunk=>{bytes+=chunk.length;if(bytes>2*1024*1024||chunks.length>=256){received.reject(Error('Owned HTTP body/chunk limit exceeded.'));res.destroy();return;}chunks.push(chunk);});res.on('end',()=>received.resolve({bytes:Buffer.concat(chunks),headers:res.headers}));}).on('error',received.reject);
  const value=await received.promise;await handlerDone.promise;await Promise.all(jobs);assert.deepEqual(errors,[]);assert.ok(trace.includes('write:false'),'native return value, not fabricated backpressure');assert.ok(trace.indexOf('native-drain')>trace.indexOf('write:false'));assert.ok(trace.indexOf('page-settled')>trace.indexOf('native-drain'));
  const result=await readEvidenceProgress(new Response(value.bytes,{headers:value.headers}),{expected:authority});assert.equal(result.status,'complete');assert.deepEqual(result.snapshot,terminal);assert.equal(local.terminal,'complete');assert.equal(local.bytes,value.bytes.length);
 });
});

test('actual explicit client disconnect retires response signal and rejects further writer handoff', {timeout:10000},async t=>{
 const handlerDone=deferred();let signalRetired=false,nextRejected=false,local,writeCount=0;
 await ownedHTTP(t,async(_req,res,signal)=>{
  const original=res.write;res.write=function(...args){writeCount++;return Reflect.apply(original,this,args);};const retired=deferred(),stop=()=>retired.resolve();signal.addEventListener('abort',stop,{once:true});
  try{const writer=createEvidenceProgressWriter(res,{signal,streamId:'real-http-abort'});await writer.page({authority,page:{...root,truncated:true}});if(signal.aborted)stop();await retired.promise;signalRetired=signal.aborted;await assert.rejects(writer.page({authority,page:{...root,start:0,end:8,depth:1}}),{name:'AbortError'});nextRejected=true;local=writer.snapshot();handlerDone.resolve();}
  catch(error){handlerDone.reject(error);throw error;}finally{signal.removeEventListener('abort',stop);}
 },async({request,jobs,errors})=>{
  const clientAborted=deferred();let aborted=false;request((res,req)=>{let bytes=0;res.on('error',error=>{if(!aborted)clientAborted.reject(error);});res.on('data',chunk=>{bytes+=chunk.length;if(bytes>64*1024){clientAborted.reject(Error('Initial root exceeds owned HTTP bound.'));res.destroy();return;}if(!aborted&&chunk.includes(10)){aborted=true;res.destroy();req.destroy();clientAborted.resolve();}});res.on('end',()=>{if(!aborted)clientAborted.reject(Error('Expected native client abort, not clean EOF.'));});}).on('error',error=>{if(!aborted)clientAborted.reject(error);});
  await clientAborted.promise;await handlerDone.promise;await Promise.all(jobs);assert.deepEqual(errors,[]);assert.equal(signalRetired,true);assert.equal(nextRejected,true);assert.equal(writeCount,1);assert.equal(local.terminal,null);assert.equal(local.pages,1);
 });
});
