import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import express from 'express';
import {once} from 'node:events';
import {WebSocket,WebSocketServer} from 'ws';
import {createWorkspacePersistence} from '../server/workspace-persistence.js';
import {createWorkspaceDurableReads} from '../server/workspace-durable-reads.js';
import {installWorkspaceCollectionRoutes} from '../server/workspace-document-routes.js';
import {installWorkspaceConflictRoutes,installWorkspaceMutationRoutes} from '../server/workspace-mutation-routes.js';
import {initialState} from '../shared/model.js';
import {installWorkspaceSocket} from '../server/workspace-socket.js';
import {publicWorkspaceMembers,workspaceSummary} from '../server/workspace-summary.js';
import {bounded,createDurableHttpResources} from './helpers/durable-http-resources.js';
const deferred=()=>{let resolve;const promise=new Promise(yes=>resolve=yes);return {promise,resolve};};
async function fixture(t){
 const resources=await createDurableHttpResources(t,'biolens-durable-adapter-'),{directory}=resources;
 const state={...initialState(),name:'saved',sequence:'ACGT'},db={users:{u:{id:'u',name:'User',guest:false,passwordHash:'SECRET'}},workspaces:{A:{id:'A',owner:'u',members:['u','missing'],revision:0,updatedAt:0,initial:state,state:structuredClone(state),events:[],conflicts:[{id:'c',status:'open',parentRevision:0}]}}};
 let auth={token:'token',userId:'u',user:db.users.u},gate=null,entered=null,reads=0,failSave=false,saveGate=null,saveEntered=null;
 const persistence=createWorkspacePersistence({directory,getDatabase:()=>db,io:{...fs,rename:async(...args)=>{if(saveGate){saveEntered.resolve();await saveGate.promise;}if(failSave)throw Error('Injected durable save failure');return fs.rename(...args);}}});resources.attach({persistence,beforeCleanup:()=>{gate?.resolve();saveGate?.resolve();}});await persistence.load();await persistence.save({workspaceIds:['A']});
 const session=req=>req.headers.cookie==='token'?auth:null;
 const data=w=>({...w,members:publicWorkspaceMembers(w,id=>db.users[id],u=>({id:u.id,name:u.name,guest:u.guest}))});
 const durableReads=createWorkspaceDurableReads({session,getDatabase:()=>db,getDescriptor:persistence.getCommittedDescriptor,listDescriptors:persistence.listCommittedDescriptors,data,readWorkspace:async(...args)=>{reads++;entered?.resolve();if(gate)await gate.promise;return resources.track(persistence.readCommittedWorkspace(...args));}});
 const app=express();app.use(express.json());const authorize=(req,res,next)=>{req.auth=session(req);if(!req.auth)return res.status(401).json({error:'Sign in'});next();};
 installWorkspaceCollectionRoutes(app,{authorize,limited:(_q,_s,next)=>next(),workspace:req=>db.workspaces[req.params.id],save:persistence.save,transactInvitation:persistence.transactInvitation,newWorkspace:()=>{throw Error('No implicit create');},summary:workspaceSummary,data,publicUser:u=>u,broadcast:()=>{},getDatabase:()=>db,durableReads});
 const deps={authorize,workspace:req=>db.workspaces[req.params.id],save:persistence.save,data,broadcast:()=>{},durableReads};installWorkspaceConflictRoutes(app,deps);installWorkspaceMutationRoutes(app,deps);
 app.get('/error/:id',authorize,(req,res)=>durableReads.error(req,res,409,'Original conflict',{conflictId:'c'}));
 const server=http.createServer(app),wss=new WebSocketServer({noServer:true}),peers=new Map();
 resources.attach({server,wss,peers});
 const broadcast=(_id,packet)=>{for(const peer of peers.values())if(peer.socket.readyState===WebSocket.OPEN)peer.socket.send(JSON.stringify(packet));};
 installWorkspaceSocket(server,{wss,session,getDatabase:()=>db,getDescriptor:persistence.getCommittedDescriptor,durableReads,allowedOrigin:()=>true,peers,broadcast,presence:()=>[...peers.values()].map(p=>({cursor:p.cursor})),randomUUID:()=>String(Math.random())});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;
 app.use((error,_req,res,_next)=>res.status(500).json({error:error.message}));
 return {db,persistence,peers,directory,get reads(){return reads;},set failSave(value){failSave=value;},set auth(value){auth=value;},holdSave(){saveGate=deferred();saveEntered=deferred();return {entered:saveEntered,release:()=>{saveGate.resolve();saveGate=null;}};},hold(){gate=deferred();entered=deferred();return {entered,release:()=>{gate.resolve();gate=null;}};},get:(url,options={})=>fetch(base+url,{headers:{cookie:'token'},...options}),post:(url,body)=>fetch(base+url,{method:'POST',headers:{cookie:'token','Content-Type':'application/json'},body:JSON.stringify(body)}),socket:(id='A')=>new WebSocket(base.replace('http','ws')+'/socket?workspace='+id,{headers:{cookie:'token'}})};
}

test('invitation GET reads saved role/token without rotation, rejects nonowner and ignores failed replacement bytes',{timeout:20000},async t=>{
 const f=await fixture(t),before=structuredClone(f.db.workspaces.A);
 const empty=await f.get('/api/workspaces/A/invite');assert.equal(empty.status,200);assert.deepEqual(await empty.json(),{invite:null,role:'editor'});assert.deepEqual(f.db.workspaces.A,before);
 const created=await f.post('/api/workspaces/A/invite',{role:'viewer'});assert.equal(created.status,200);const saved=await created.json();assert.equal(saved.role,'viewer');assert.match(saved.invite,/^[0-9a-f]{48}$/);
 assert.deepEqual(await(await f.get('/api/workspaces/A/invite')).json(),saved);
 f.failSave=true;assert.equal((await f.post('/api/workspaces/A/invite',{role:'editor'})).status,500);f.failSave=false;
 assert.deepEqual(await(await f.get('/api/workspaces/A/invite')).json(),saved,'failed persistence does not expose live replacement');
 assert.equal(f.db.workspaces.A.invite,saved.invite,'failed replacement retains effective join token');assert.equal(f.db.workspaces.A.inviteRole,'viewer');
 f.auth={token:'token',userId:'missing',user:{id:'missing'}};const denied=await f.get('/api/workspaces/A/invite');assert.equal(denied.status,403);assert.equal(JSON.stringify(await denied.json()).includes(saved.invite),false);
});
test('held invitation transaction never publishes prospective token and concurrent replacement cannot supersede it',{timeout:20000},async t=>{
 const f=await fixture(t),saved=await(await f.post('/api/workspaces/A/invite',{role:'viewer'})).json(),held=f.holdSave();
 const pending=f.post('/api/workspaces/A/invite',{role:'editor'});
 try{await bounded(held.entered.promise);assert.equal(f.db.workspaces.A.invite,saved.invite);assert.equal(f.db.workspaces.A.inviteRole,'viewer');const overlap=await f.post('/api/workspaces/A/invite',{role:'viewer'});assert.equal(overlap.status,409);}
 finally{held.release();}
 const response=await pending;assert.equal(response.status,200);const next=await response.json();assert.notEqual(next.invite,saved.invite);assert.equal(next.role,'editor');assert.equal(f.db.workspaces.A.invite,next.invite);
 assert.deepEqual(await(await f.get('/api/workspaces/A/invite')).json(),next);
});
test('actual HTTP list/detail/errors expose committed bytes, omit missing profiles, preserve canonical member count',{timeout:20000},async t=>{
 const f=await fixture(t);f.db.workspaces.A.state.name='UNSAVED';f.db.workspaces.A.conflicts[0].status='resolved';
 const list=await(await f.get('/api/workspaces')).json();assert.equal(list[0].name,'saved');assert.equal(list[0].members,2);assert.equal(f.reads,0);
 const work=await(await f.get('/api/workspaces/A')).json();assert.equal(work.state.name,'saved');assert.deepEqual(work.members,[{id:'u',name:'User',guest:false}]);assert.equal(JSON.stringify(work).includes('SECRET'),false);
 const error=await f.get('/error/A');assert.equal(error.status,409);const body=await error.json();assert.equal(body.conflict.status,'open');assert.equal(body.workspace.conflicts[0].status,'open');
});

test('actual HTTP unavailable and changed-cookie authority never supplement errors with live workspace',{timeout:20000},async t=>{
 const f=await fixture(t);f.db.workspaces.B={...f.db.workspaces.A,id:'B'};
 f.failSave=true;await assert.rejects(f.persistence.save({workspaceIds:['B']}),/Injected durable save failure/);f.failSave=false;
 assert.deepEqual((await(await f.get('/api/workspaces')).json()).map(w=>w.id),['A']);
 const missing=await f.get('/api/workspaces/B');assert.equal(missing.status,503);assert.equal(Object.hasOwn(await missing.json(),'workspace'),false);
 const held=f.hold(),request=f.get('/error/A');try{await bounded(held.entered.promise);f.auth={token:'replacement',userId:'u'};}finally{held.release();}
 const response=await request;assert.equal(response.status,409);assert.deepEqual(await response.json(),{error:'Original conflict'});
});

test('actual websocket waits for durable read, sends saved head, and uses latest committed cursor length',{timeout:20000},async t=>{
 const f=await fixture(t),held=f.hold(),ws=f.socket(),messages=[];ws.on('error',()=>{});ws.on('message',raw=>messages.push(JSON.parse(raw)));t.after(()=>ws.terminate());
 const opened=once(ws,'open');try{await bounded(held.entered.promise);assert.equal(f.peers.size,0);f.db.workspaces.A.state.sequence='A';}finally{held.release();}
 await bounded(opened);while(!messages.some(m=>m.type==='sync'))await bounded(once(ws,'message'));
 assert.equal(messages.find(m=>m.type==='sync').workspace.state.sequence,'ACGT');ws.send(JSON.stringify({type:'cursor',position:3}));
 while([...f.peers.values()][0].cursor!==3)await bounded(once(ws,'message'));assert.equal([...f.peers.values()][0].cursor,3);
 await f.persistence.save({workspaceIds:['A']});await new Promise(resolve=>setTimeout(resolve,60));ws.send(JSON.stringify({type:'cursor',position:2}));await new Promise(resolve=>setTimeout(resolve,60));assert.equal([...f.peers.values()][0].cursor,3);
});

test('actual websocket close and membership revocation during cold read never register peers',{timeout:20000},async t=>{
 const f=await fixture(t),held=f.hold(),ws=f.socket();ws.on('error',()=>{});
 try{await bounded(held.entered.promise);f.db.workspaces.A.members=[];ws.terminate();}finally{held.release();}
 await new Promise(resolve=>setImmediate(resolve));assert.equal(f.peers.size,0);
});

test('failed real conflict save stays open through GET/errors/sync and exact durable retry resolves once',{timeout:20000},async t=>{
 const f=await fixture(t),body={resolution:'keep-current',revision:0};f.failSave=true;
 assert.equal((await f.post('/api/workspaces/A/conflicts/c/resolve',body)).status,500);assert.equal(f.db.workspaces.A.conflicts[0].status,'resolved');
 const old=await(await f.get('/api/workspaces/A')).json();assert.equal(old.revision,0);assert.equal(old.conflicts[0].status,'open');
 const reloaded=await createWorkspacePersistence({directory:f.directory}).load();assert.equal(reloaded.workspaces.A.conflicts[0].status,'open');
 const error=await(await f.get('/error/A')).json();assert.equal(error.conflict.status,'open');
 const ws=f.socket();ws.on('error',()=>{});t.after(()=>ws.terminate());const sync=await bounded(new Promise(resolve=>ws.on('message',raw=>{const m=JSON.parse(raw);if(m.type==='sync')resolve(m);})));assert.equal(sync.workspace.conflicts[0].status,'open');
 f.failSave=false;const retry=await f.post('/api/workspaces/A/conflicts/c/resolve',body);assert.equal(retry.status,200);const accepted=await retry.json();assert.equal(accepted.workspace.conflicts[0].status,'resolved');assert.equal(f.db.workspaces.A.events.length,1);
 const final=await(await f.get('/api/workspaces/A')).json();assert.equal(final.revision,1);assert.equal(final.conflicts[0].status,'resolved');
});

test('actual HTTP abort settles without publishing or leaving reader admission occupied',{timeout:20000},async t=>{
 const f=await fixture(t),held=f.hold(),controller=new AbortController(),request=f.get('/api/workspaces/A',{signal:controller.signal});request.catch(()=>{});
 try{await bounded(held.entered.promise);controller.abort();await assert.rejects(bounded(request),error=>error.name==='AbortError');}
 finally{controller.abort();held.release();}
 await bounded((async()=>{while(f.persistence.committedReadStats().active)await new Promise(resolve=>setImmediate(resolve));})());assert.equal(f.db.workspaces.A.revision,0);
});

test('actual websocket unavailable raw handshake returns503 without peers or sync',{timeout:20000},async t=>{
 const f=await fixture(t);f.db.workspaces.B={...f.db.workspaces.A,id:'B'};const ws=f.socket('B');ws.on('error',()=>{});t.after(()=>ws.terminate());
 const status=await bounded(new Promise(resolve=>ws.on('unexpected-response',(_req,response)=>{response.resume();resolve(response.statusCode);})));assert.equal(status,503);assert.equal(f.peers.size,0);
});

test('live-only pending member and revoked live member cannot pass committed read admission',{timeout:20000},async t=>{
 const f=await fixture(t);f.db.users.v={id:'v',name:'Pending',guest:false};f.db.workspaces.A.members.push('v');f.auth={token:'token',userId:'v',user:f.db.users.v};
 assert.equal((await f.get('/api/workspaces/A')).status,503);assert.deepEqual(await(await f.get('/api/workspaces')).json(),[]);assert.equal(f.reads,0);
 f.auth={token:'token',userId:'u',user:f.db.users.u};f.db.workspaces.A.members=['v'];assert.equal((await f.get('/api/workspaces/A')).status,404);assert.equal(f.reads,0);
});
