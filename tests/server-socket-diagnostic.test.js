import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter,errorMonitor} from 'node:events';
const loaded=await import('../server/socket-lifecycle-diagnostic.js').catch(error=>({loadError:error.code}));
const create=(...args)=>{assert.equal(typeof loaded.createSocketLifecycleDiagnostic,'function','New diagnostic contract is not implemented');return loaded.createSocketLifecycleDiagnostic(...args);};
function fixture(options={}){const server=new EventEmitter(),lines=[];let time=100;const capture=create(server,{enabled:true,now:()=>++time,emit:row=>lines.push(row),...options});return {server,lines,capture};}
function connect(f){const socket=new EventEmitter();f.server.emit('connection',socket);return socket;}
function request(f,socket,url='/api/workspaces/PRIVATE-owner/events'){const req=new EventEmitter(),res=new EventEmitter();Object.assign(req,{socket,url,method:'POST',headers:{cookie:'SECRET-cookie'},body:'SECRET-body',complete:true});Object.assign(res,{statusCode:200,writableFinished:false});f.server.emit('request',req,res);return {req,res};}

test('disabled socket diagnostics attach no listeners read no clock and write nothing',()=>{
 const server=new EventEmitter();let writes=0,clocks=0;const capture=create(server,{enabled:false,now:()=>{clocks++;return 0;},emit:()=>writes++});
 assert.equal(server.eventNames().length,0);assert.equal(capture.snapshot().enabled,false);capture.finish('disabled');assert.equal(writes,0);assert.equal(clocks,0);
});
test('socket and request lifecycles retain monotonic IDs but never request identity values',()=>{
 const f=fixture(),socket=connect(f),{req,res}=request(f,socket,'/api/workspaces/PRIVATE-owner/events?token=SECRET-query');
 req.emit('close');res.writableFinished=true;res.emit('finish');res.emit('close');socket.emit('end');socket.emit('close',false);f.server.emit('close');
 const final=f.lines.at(-1);assert.equal(final.kind,'summary');assert.equal(final.accepted,false);assert.equal(final.captureComplete,true);assert.equal(final.deliveryConfirmed,false);assert.equal(f.capture.finish().accepted,true);assert.equal(final.remainingSockets,0);assert.equal(final.remainingRequests,0);
 const rows=f.lines.filter(row=>row.kind==='event');assert.deepEqual(rows.map(row=>row.event),['socket-open','request-ingress','request-close','response-finish','response-close','socket-end','socket-close']);
 assert.equal(rows.find(row=>row.event==='request-ingress').routeClass,'workspace-events');assert.ok(rows.every((row,index)=>index===0||row.elapsedMs>=rows[index-1].elapsedMs));
 assert.ok(rows.filter(row=>row.requestId).every(row=>row.requestId===1));assert.ok(rows.every(row=>row.socketId===1));
 const raw=JSON.stringify(f.lines);for(const secret of ['PRIVATE-owner','SECRET-query','SECRET-cookie','SECRET-body','token=','headers'])assert.equal(raw.includes(secret),false);
 assert.equal(socket.listenerCount('close'),0);assert.equal(req.listenerCount('aborted'),0);assert.equal(res.listenerCount('finish'),0);
});
test('error monitoring is passive and reset/aborted evidence is not success or cause proof',()=>{
 const f=fixture(),socket=connect(f),{req,res}=request(f,socket);const error=Object.assign(Error('SECRET-path /private'),{code:'ECONNRESET'});
 assert.throws(()=>socket.emit('error',error),/SECRET-path/,'Observer cannot swallow otherwise unhandled socket errors');
 req.emit('aborted');res.emit('close');req.emit('close');socket.emit('close',true);f.server.emit('close');
 assert.equal(f.lines.at(-1).captureComplete,true,'Complete diagnostic observation can contain a failed request');assert.equal(f.lines.at(-1).accepted,false,'Persistent delivery is externally unconfirmed');assert.ok(f.lines.some(row=>row.event==='socket-error'&&row.code==='ECONNRESET'));assert.ok(f.lines.some(row=>row.event==='request-aborted'));assert.equal(JSON.stringify(f.lines).includes('SECRET-path'),false);
 assert.equal(socket.listenerCount(errorMonitor),0);
});
test('overflow incomplete lifecycle and failed sink remain explicitly unconfirmed without killing server',()=>{
 const f=fixture({recordLimit:2}),socket=connect(f);request(f,socket);socket.emit('end');const result=f.capture.finish('explicit-stop');
 assert.equal(result.accepted,false);assert.equal(result.overflow,true);assert.equal(result.remainingSockets,1);assert.equal(result.remainingRequests,1);assert.ok(f.lines.some(row=>row.kind==='invalid'));assert.equal(f.lines.at(-1).kind,'summary');
 let writes=0;const broken=fixture({emit:()=>{writes++;throw Error('PRIVATE sink');}});connect(broken);assert.equal(broken.capture.finish('explicit-stop').accepted,false);assert.ok(writes>0);
 const clock=fixture({now:()=>NaN});connect(clock);assert.equal(clock.capture.finish('explicit-stop').accepted,false);
});
test('unknown codes and URL classes cannot disclose literal identifiers and bounds cannot increase',()=>{
 const f=fixture(),socket=connect(f),{req,res}=request(f,socket,'/api/workspaces/PRIVATE-123/unknown/PRIVATE-456?cookie=SECRET');
 socket.on('error',()=>{});socket.emit('error',Object.assign(Error('SECRET message'),{code:'PRIVATE_SECRET_CODE'}));res.emit('close');req.emit('close');socket.emit('close',false);f.server.emit('close');
 assert.equal(f.lines.find(row=>row.event==='request-ingress').routeClass,'other-api');assert.equal(f.lines.find(row=>row.event==='socket-error').code,'OTHER');assert.equal(JSON.stringify(f.lines).includes('PRIVATE'),false);
 assert.throws(()=>fixture({recordLimit:2049}),/only be reduced/);assert.throws(()=>fixture({socketLimit:257}),/only be reduced/);assert.throws(()=>fixture({requestLimit:1025}),/only be reduced/);
 const missing=fixture();request(missing,new EventEmitter());assert.equal(missing.capture.finish('explicit-stop').accepted,false);
});
test('final-summary-only sink failure cannot emit accepted evidence before rejecting delivery',()=>{
 for(const mode of ['false','throw']){
  const delivered=[];const f=fixture({emit:row=>{delivered.push(structuredClone(row));if(row.kind==='summary'){if(mode==='throw')throw Error('final sink failure');return false;}}});
  const socket=connect(f);socket.emit('close',false);const result=f.capture.finish('explicit-stop');
  assert.equal(result.accepted,false);assert.equal(result.sinkFailed,true);
  assert.equal(delivered.at(-1).accepted,false,'A handed-off summary cannot claim acceptance before its own delivery outcome');
 }
});
test('server close waits for both actual request and response close plus socket close',()=>{
 const f=fixture(),socket=connect(f),{req,res}=request(f,socket);res.emit('close');f.server.emit('close');
 assert.equal(f.lines.some(row=>row.kind==='summary'),false);assert.equal(f.capture.snapshot().remainingRequests,1);
 socket.emit('close',false);assert.equal(f.lines.some(row=>row.kind==='summary'),false);
 req.emit('close');assert.equal(f.lines.at(-1).kind,'summary');assert.equal(f.lines.at(-1).captureComplete,true);assert.equal(f.capture.finish().accepted,true);
 assert.equal(f.lines.filter(row=>row.event==='request-close').length,1);
});
