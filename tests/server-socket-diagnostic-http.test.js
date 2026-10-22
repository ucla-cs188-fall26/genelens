// Real owned Node HTTP transport only; not the BioLens app, original ECONNRESET
// reproduction, browser/provider evidence or a latency/keepalive experiment.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {createSocketLifecycleDiagnostic} from '../server/socket-lifecycle-diagnostic.js';

const timeouts=server=>({keepAliveTimeout:server.keepAliveTimeout,headersTimeout:server.headersTimeout,requestTimeout:server.requestTimeout,timeout:server.timeout});
async function listen(server){server.listen(0,'127.0.0.1');await once(server,'listening');return server.address().port;}
async function close(server,agent){agent?.destroy();if(!server.listening)return;await new Promise((resolve,reject)=>{server.close(error=>error?reject(error):resolve());server.closeAllConnections();});}
async function withinTest(promise,signal){let abort;const cancelled=new Promise((_,reject)=>{abort=()=>reject(Error('Owned HTTP fixture cancelled'));if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});});try{return await Promise.race([promise,cancelled]);}finally{signal.removeEventListener('abort',abort);}}
function get(port,agent,path){return new Promise((resolve,reject)=>{
 const request=http.get({host:'127.0.0.1',port,path,agent,headers:{Cookie:'SECRET_cookie'}},response=>{
  let body='';response.setEncoding('utf8');response.on('data',chunk=>{body+=chunk;if(body.length>1024)request.destroy(Error('Owned fixture response exceeds bound'));});
  response.once('error',reject);response.once('end',()=>resolve({status:response.statusCode,body,reused:request.reusedSocket}));
 });request.once('error',reject);
});}
function assertPrivate(lines){const raw=JSON.stringify(lines);for(const secret of ['PRIVATE_workspace','PRIVATE_query','SECRET_cookie','SECRET_body','headers','remoteAddress'])assert.equal(raw.includes(secret),false);}
const lifecycleEvidence=(final,lines)=>JSON.stringify({final,events:lines.map(({kind,event,socketId,requestId,complete,finished,writableFinished,captureComplete,accepted})=>({kind,event,socketId,requestId,complete,finished,writableFinished,captureComplete,accepted}))});

test('real two keepalive requests share diagnostic socket identity with unchanged Node timeouts', {timeout:10000},async t=>{
 const lines=[],server=http.createServer((_req,res)=>{res.setHeader('Content-Type','application/json');res.end('{"ok":true}');}),original=timeouts(server);
 const capture=createSocketLifecycleDiagnostic(server,{enabled:true,emit:row=>lines.push(structuredClone(row))}),agent=new http.Agent({keepAlive:true,maxSockets:1});
 let ownedSocket;server.once('connection',socket=>{ownedSocket=socket;});
 try{
  const port=await withinTest(listen(server),t.signal),first=await withinTest(get(port,agent,'/api/workspaces/PRIVATE_workspace?token=PRIVATE_query'),t.signal),second=await withinTest(get(port,agent,'/api/workspaces/PRIVATE_workspace?token=PRIVATE_query'),t.signal);
  assert.deepEqual({status:first.status,body:first.body},{status:200,body:'{"ok":true}'});assert.equal(second.status,200);assert.equal(second.reused,true);
  const ownedSocketClosed=new Promise(resolve=>ownedSocket.once('close',resolve));await close(server,agent);await withinTest(ownedSocketClosed,t.signal);const final=capture.finish();assert.equal(final.localResultOnly,true);assert.equal(final.accepted,true,lifecycleEvidence(final,lines));assert.equal(final.remainingSockets,0);assert.equal(final.remainingRequests,0);
  const ingress=lines.filter(row=>row.event==='request-ingress');assert.equal(ingress.length,2);assert.deepEqual(ingress.map(row=>row.requestId),[1,2]);assert.equal(ingress[0].socketId,ingress[1].socketId);assert.ok(ingress.every(row=>row.method==='GET'&&row.routeClass==='workspace-read'));
  assert.equal(lines.filter(row=>row.event==='socket-open').length,1);assert.equal(lines.filter(row=>row.event==='response-finish').length,2);assert.equal(lines.filter(row=>row.event==='response-close').length,2);assert.equal(lines.filter(row=>row.event==='socket-close').length,1);
  assert.equal(lines.filter(row=>row.event==='request-close'&&row.complete===true).length,2);
  assert.equal(lines.at(-1).kind,'summary');assert.equal(lines.at(-1).captureComplete,true);assert.equal(lines.at(-1).deliveryConfirmed,false);assert.equal(lines.at(-1).accepted,false);assert.deepEqual(timeouts(server),original);assertPrivate(lines);
 }finally{await close(server,agent);capture.finish('explicit-stop');}
});

test('real explicitly aborted incomplete client body is observed without inventing server failure cause', {timeout:10000},async t=>{
 const lines=[],serverErrors=[];let entered;
 const ingress=new Promise(resolve=>entered=resolve),server=http.createServer((req,res)=>{req.on('error',error=>serverErrors.push(error.code));res.on('error',error=>serverErrors.push(error.code));entered({req,res});}),original=timeouts(server);
 const capture=createSocketLifecycleDiagnostic(server,{enabled:true,emit:row=>lines.push(structuredClone(row))});let client;
 try{
  const port=await withinTest(listen(server),t.signal);client=http.request({host:'127.0.0.1',port,path:'/api/workspaces/PRIVATE_workspace/events?token=PRIVATE_query',method:'POST',headers:{'Content-Length':'1024',Cookie:'SECRET_cookie'}});
  const clientErrors=[];client.on('error',error=>clientErrors.push(error.message));const clientClosed=new Promise(resolve=>client.once('close',resolve));
  client.write('SECRET_body');const {req,res}=await withinTest(ingress,t.signal);
  const aborted=new Promise(resolve=>req.once('aborted',resolve)),requestClosed=new Promise(resolve=>req.once('close',resolve)),responseClosed=new Promise(resolve=>res.once('close',resolve)),socketClosed=new Promise(resolve=>req.socket.once('close',resolve));
  client.destroy(Error('Controlled owned client abort'));await withinTest(Promise.all([clientClosed,aborted,requestClosed,responseClosed,socketClosed]),t.signal);await close(server);
  const final=capture.finish();assert.equal(final.accepted,true,'Only local complete diagnostic observation, not request success');assert.equal(final.localResultOnly,true);assert.equal(lines.at(-1).accepted,false);
  assert.deepEqual(clientErrors,['Controlled owned client abort']);assert.ok(lines.some(row=>row.event==='request-aborted'));assert.ok(lines.some(row=>row.event==='request-close'&&row.complete===false),lifecycleEvidence(final,lines));assert.ok(lines.some(row=>row.event==='response-close'&&row.finished===false&&row.writableFinished===false));assert.equal(lines.filter(row=>row.event==='response-finish').length,0);
  assert.equal(final.remainingSockets,0);assert.equal(final.remainingRequests,0);assert.deepEqual(timeouts(server),original);assertPrivate(lines);
  // Literal transport codes, if emitted, are observations only; do not require
  // a particular OS FIN/RST choice or equate this deliberate abort with origin.
  assert.ok(serverErrors.every(code=>typeof code==='string'||code===undefined));
 }finally{client?.destroy();await close(server);capture.finish('explicit-stop');}
});

test('real HTTP default-off diagnostic adds no listener clock or output behavior', {timeout:10000},async t=>{
 const server=http.createServer((_req,res)=>res.end('ok')),original=timeouts(server),events=server.eventNames(),listeners=new Map(events.map(event=>[event,server.listeners(event)]));let clocks=0,writes=0;
 const capture=createSocketLifecycleDiagnostic(server,{now:()=>{clocks++;return 0;},emit:()=>writes++}),agent=new http.Agent({keepAlive:true,maxSockets:1});
 assert.deepEqual(server.eventNames(),events);for(const [event,expected]of listeners)assert.deepEqual(server.listeners(event),expected);
 try{const port=await withinTest(listen(server),t.signal),result=await withinTest(get(port,agent,'/api/workspaces/PRIVATE_workspace'),t.signal);assert.equal(result.status,200);assert.equal(result.body,'ok');await close(server,agent);assert.deepEqual(capture.finish(),{enabled:false});assert.equal(clocks,0);assert.equal(writes,0);assert.deepEqual(timeouts(server),original);}
 finally{await close(server,agent);}
});
