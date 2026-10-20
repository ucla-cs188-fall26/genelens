import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import {once} from 'node:events';
import {createServerShutdown} from '../server/server-shutdown.js';
import {createAutomaticPolicyService} from '../server/automatic-policy-service.js';
import {computationInputHash} from '../server/computation-policy.js';
import {testAF3ProviderConfiguration} from './helpers/alphafold-provider-fixture.js';
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
async function bounded(promise){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Harness deadline')),3000);})]);}finally{clearTimeout(timer);}}

test('installed HTTP owner drains held mutation and rejects subsequent keepalive request',{timeout:6000},async()=>{
 const entered=defer(),release=defer(),denied=defer(),exits=[],captures=[];let revision=0,owner,socket;
 const server=http.createServer(async(req,res)=>{
  owner.admission(req,res,async()=>{entered.resolve();await release.promise;revision++;res.end('saved mutation');});
  if(owner.isStopping()&&res.statusCode===503)denied.resolve();
 });
 owner=createServerShutdown({server,peers:new Map(),save:async()=>captures.push(revision),stopWorkers:async()=>{},exit:code=>exits.push(code),report:()=>{}});
 server.listen(0,'127.0.0.1');await bounded(once(server,'listening'));
 try{
  socket=net.connect(server.address().port,'127.0.0.1');socket.on('error',()=>{});socket.resume();await bounded(once(socket,'connect'));
  socket.write('GET /held HTTP/1.1\r\nHost: localhost\r\n\r\n');await bounded(entered.promise);
  const flight=owner.start();assert.deepEqual(captures,[]);
  socket.write('GET /new HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n');await bounded(denied.promise);
  assert.deepEqual(captures,[]);release.resolve();assert.equal(await bounded(flight),0);assert.deepEqual(captures,[1]);assert.deepEqual(exits,[0]);
 }finally{release.resolve();socket?.destroy();server.closeAllConnections();await bounded(owner.start());await bounded(new Promise(resolve=>server.close(()=>resolve())));}
});

for(const beforeShutdown of [false,true])test(`disconnected admitted mutation never certifies final capture (${beforeShutdown?'before':'during'} shutdown)`,{timeout:6000},async()=>{
 const entered=defer(),release=defer(),finished=defer(),responseClosed=defer(),captures=[],exits=[];let revision=0,owner,socket,flight;
 const server=http.createServer((req,res)=>owner.admission(req,res,async()=>{
  res.once('close',()=>responseClosed.resolve());entered.resolve();await release.promise;revision++;res.end();finished.resolve();
 }));
 owner=createServerShutdown({server,peers:new Map(),stopWorkers:async()=>{},save:async()=>captures.push(revision),exit:code=>exits.push(code),report:()=>{}});
 server.listen(0,'127.0.0.1');await bounded(once(server,'listening'));
 try{
  socket=net.connect(server.address().port,'127.0.0.1');socket.on('error',()=>{});socket.resume();await bounded(once(socket,'connect'));socket.write('GET /held HTTP/1.1\r\nHost: localhost\r\n\r\n');await bounded(entered.promise);
  if(!beforeShutdown)flight=owner.start();socket.destroy();await bounded(responseClosed.promise);if(beforeShutdown)flight=owner.start();
  assert.equal(await bounded(flight),1);assert.deepEqual(captures,[]);assert.deepEqual(exits,[1]);assert.equal(revision,0);
  release.resolve();await bounded(finished.promise);assert.equal(revision,1);assert.deepEqual(captures,[]);assert.deepEqual(exits,[1]);
 }finally{release.resolve();socket?.destroy();server.closeAllConnections();await bounded(owner.start());await bounded(finished.promise);await bounded(new Promise(resolve=>server.close(()=>resolve())));}
});

test('queued automatic activation sees shutdown before adapter and persists honest failure',{timeout:6000},async()=>{
 let stopping=false,calls=0;const persisted=[],workspace={id:'w',owner:'u',members:['u'],state:{sequence:'ATG'}};
 const configured=testAF3ProviderConfiguration();
 const service=createAutomaticPolicyService({isStopping:()=>stopping,getUser:id=>({id}),config:()=>configured,submitAlphaFold:async()=>{calls++;return {id:'forbidden'};},persist:async()=>persisted.push(structuredClone(workspace))});
 const input={input:{name:'Prepared',type:'protein',sequence:'MKL',seed:1,partners:[]},providerIdentity:configured.providerIdentity,providerContractHash:configured.providerContractHash};
 const policy=await service.arm(workspace,'u',{name:'Shutdown dispatch fence',mode:'automatic-exact-once',action:'alphafold3',provider:'configured-af3',input,inputHash:computationInputHash(input),consent:true,confirmAutomatic:true,expiresAt:Date.now()+60000});
 stopping=true;await bounded(service.wait());assert.equal(calls,0);assert.equal(policy.activation.status,'failed');assert.equal(workspace.computationRuns[0].status,'failed');assert.equal(persisted.at(-1).computationPolicies[0].activation.status,'failed');assert.equal(workspace.state.sequence,'ATG');
});
