import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import http from 'node:http';
import express from 'express';
import {WebSocket,WebSocketServer} from 'ws';
import {createWorkspacePersistence} from '../server/workspace-persistence.js';
import {createWorkspaceDurableReads} from '../server/workspace-durable-reads.js';
import {installWorkspaceConflictRoutes} from '../server/workspace-mutation-routes.js';
import {installWorkspaceSocket} from '../server/workspace-socket.js';
import {initialState} from '../shared/model.js';
import {bounded,createDurableHttpResources} from './helpers/durable-http-resources.js';

const filename=id=>createHash('sha256').update(id).digest('hex')+'.json';
async function fixture(t){
 const resources=await createDurableHttpResources(t,'biolens-durable-fault-http-'),{directory,clients}=resources;
 const make=id=>{const state={...initialState(),name:id,sequence:'ACGT'};return {id,owner:'u',members:['u'],initial:structuredClone(state),state,events:[],revision:0,updatedAt:0,conflicts:[{id:'conflict',status:'open',parentRevision:0}]};};
 const db={users:{u:{id:'u',name:'User',guest:false}},sessions:{},workspaces:{A:make('A'),B:make('B')}};
 let failure=null;const broadcasts=[];
 const shouldFail=(phase,file)=>failure?.phase===phase&&path.basename(file).startsWith(filename(failure.id));
 const io={...fs,open:async(file,flags)=>{const handle=await fs.open(file,flags);if(flags!=='w')return handle;return {writeFile:async(...args)=>{if(shouldFail('write',file))throw Error('fault-write');return handle.writeFile(...args);},sync:async()=>{if(shouldFail('sync',file))throw Error('fault-sync');return handle.sync();},close:()=>handle.close()};},rename:async(from,to)=>{if(shouldFail('rename',to))throw Error('fault-rename');return fs.rename(from,to);}};
 const persistence=createWorkspacePersistence({directory,getDatabase:()=>db,io});resources.attach({persistence});await persistence.load();await persistence.save({workspaceIds:['A','B']});
 const save=scope=>resources.track(persistence.save(scope));
 const auth={userId:'u',token:'token',user:db.users.u},session=req=>req.headers.cookie==='token'?auth:null;
 const reads=createWorkspaceDurableReads({session,getDatabase:()=>db,getDescriptor:persistence.getCommittedDescriptor,listDescriptors:persistence.listCommittedDescriptors,readWorkspace:persistence.readCommittedWorkspace,data:w=>({...w,members:[{id:'u',name:'User',guest:false}]})});
 const app=express();app.use(express.json());const authorize=(req,res,next)=>{req.auth=session(req);if(!req.auth)return res.status(401).json({error:'Sign in'});next();};
 app.get('/api/workspaces',authorize,(req,res)=>res.json(reads.list(req)));app.get('/api/workspaces/:id',authorize,(req,res)=>reads.detail(req,res));app.get('/error/:id',authorize,(req,res)=>reads.error(req,res,409,'review again',{conflictId:'conflict'}));
 installWorkspaceConflictRoutes(app,{authorize,workspace:req=>db.workspaces[req.params.id],save,data:w=>({...w,members:[{id:'u'}]}),broadcast:(_id,packet)=>broadcasts.push(packet),durableReads:reads});
 app.use((error,_req,res,_next)=>res.status(500).json({error:error.message}));
 const server=http.createServer(app),wss=new WebSocketServer({noServer:true}),peers=new Map();resources.attach({server,wss,peers});
 installWorkspaceSocket(server,{wss,session,getDatabase:()=>db,getDescriptor:persistence.getCommittedDescriptor,durableReads:reads,allowedOrigin:()=>true,peers,broadcast:()=>{},presence:()=>[],randomUUID:()=>String(Math.random())});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;
 const request=(url,body)=>bounded(fetch(base+url,{method:body?'POST':'GET',headers:{cookie:'token',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})}));
 async function sync(){const ws=new WebSocket(base.replace('http','ws')+'/socket?workspace=A',{headers:{cookie:'token'}});clients.add(ws);ws.on('error',()=>{});return bounded(new Promise((resolve,reject)=>{ws.on('message',raw=>{const packet=JSON.parse(raw);if(packet.type==='sync'){resolve(packet.workspace);ws.close();}});ws.on('error',reject);}),'socket sync');}
 return {db,persistence,save,directory,broadcasts,sync,request,set failure(value){failure=value;}};
}

for(const phase of ['write','sync','rename'])test(`actual apply-reviewed HTTP ${phase} failure preserves committed GET/error/sync; exact retry and restart retain IDs`,{timeout:20000},async t=>{
 const f=await fixture(t),body={resolution:'apply-reviewed',revision:0,payload:{start:1,end:2,sequence:'TT'}};
 f.failure={phase,id:'A'};const failed=await f.request('/api/workspaces/A/conflicts/conflict/resolve',body);assert.equal(failed.status,500);assert.match((await failed.json()).error,new RegExp('fault-'+phase));
 const ids=f.db.workspaces.A.events.map(event=>event.id);assert.equal(ids.length,2);assert.equal(f.db.workspaces.A.state.sequence,'ATTGT');assert.equal(f.broadcasts.length,0);
 const old=await(await f.request('/api/workspaces/A')).json();assert.equal(old.revision,0);assert.equal(old.state.sequence,'ACGT');assert.equal(old.conflicts[0].status,'open');
 const error=await(await f.request('/error/A')).json();assert.equal(error.conflict.status,'open');assert.equal(error.workspace.revision,0);
 const wire=await f.sync();assert.equal(wire.revision,0);assert.equal(wire.conflicts[0].status,'open');
 const reload=await createWorkspacePersistence({directory:f.directory}).load();assert.equal(reload.workspaces.A.state.sequence,'ACGT');assert.equal(reload.workspaces.A.conflicts[0].status,'open');
 f.failure=null;const retry=await f.request('/api/workspaces/A/conflicts/conflict/resolve',body);assert.equal(retry.status,200);const accepted=await retry.json();assert.deepEqual(accepted.workspace.events.map(event=>event.id),ids);assert.equal(accepted.workspace.state.sequence,'ATTGT');assert.equal(accepted.workspace.conflicts[0].status,'resolved');assert.deepEqual(f.broadcasts.map(packet=>packet.event.id),ids);
 const restarted=await createWorkspacePersistence({directory:f.directory}).load();assert.deepEqual(restarted.workspaces.A.events.map(event=>event.id),ids);assert.equal(restarted.workspaces.A.state.sequence,'ATTGT');assert.equal(restarted.workspaces.A.conflicts[0].resolutionReceipt.editEventId,ids[0]);
});

test('actual HTTP list/detail reflect only successful scope of failed A/B batch then retryScopes promotes remainder',{timeout:20000},async t=>{
 const f=await fixture(t);for(const id of ['A','B']){f.db.workspaces[id].revision=1;f.db.workspaces[id].state.name=id+'-new';f.db.workspaces[id].updatedAt=1;}
 f.failure={phase:'rename',id:'B'};await assert.rejects(f.save({workspaceIds:['A','B']}),/fault-rename/);
 let list=await(await f.request('/api/workspaces')).json();assert.equal(list.find(w=>w.id==='A').name,'A-new');assert.equal(list.find(w=>w.id==='B').name,'B');
 assert.equal((await(await f.request('/api/workspaces/A')).json()).revision,1);assert.equal((await(await f.request('/api/workspaces/B')).json()).revision,0);
 const restart=await createWorkspacePersistence({directory:f.directory}).load();assert.equal(restart.workspaces.A.revision,1);assert.equal(restart.workspaces.B.revision,0);
 f.failure=null;await f.save({workspaceIds:[]});list=await(await f.request('/api/workspaces')).json();assert.equal(list.find(w=>w.id==='B').name,'B-new');assert.equal((await(await f.request('/api/workspaces/B')).json()).revision,1);
});
