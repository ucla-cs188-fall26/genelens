import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {createWorkspacePersistence} from '../server/workspace-persistence.js';
test('authentication, permissions, two-user collaboration, concurrency, rollback and durable restart',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'biolens-test-')),port=3100+Math.floor(Math.random()*1000),base=`http://127.0.0.1:${port}`;let proc;
 async function start(){proc=spawn(process.execPath,['server/index.js'],{env:{...process.env,PORT:String(port),BIOLENS_DATA:dir},stdio:'pipe'});let log='';proc.stderr.on('data',x=>log+=x);for(let i=0;i<100;i++){try{const r=await fetch(base+'/api/health');if(r.ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw new Error('Server did not start: '+log);}
 async function stop(){if(!proc)return;const done=once(proc,'exit');proc.kill();await done;proc=null;}
 const cookie={};async function request(who,url,body){const r=await fetch(base+'/api'+url,{method:body===undefined?'GET':'POST',headers:{...(cookie[who]?{Cookie:cookie[who]}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});if(r.headers.get('set-cookie'))cookie[who]=r.headers.get('set-cookie').split(';')[0];return {status:r.status,body:await r.json()};}
 let a,b;try{await start();assert.equal((await request('a','/workspaces')).status,401);const ua=await request('a','/auth/guest',{}),ub=await request('b','/auth/guest',{});assert.notEqual(ua.body.user.id,ub.body.user.id);let w=(await request('a','/workspaces',{name:'Collaboration test'})).body;const id=w.id;assert.equal((await request('b','/workspaces/'+id)).status,404);let n=0;
 const event=(who,type,payload,revision=w.revision,actionId='e'+n++)=>request(who,'/workspaces/'+id+'/events',{id:actionId,revision,type,payload});
 let r=await event('a','load',{sequence:'AACCGGTT',genome:'custom',chrom:'sequence',start:0});w=r.body.workspace;const inv=await request('a','/workspaces/'+id+'/invite',{});assert.equal((await request('b','/join',{invite:inv.body.invite})).status,200);assert.equal((await request('b','/workspaces/'+id+'/invite',{})).status,403);
 a=new WebSocket(`ws://127.0.0.1:${port}/socket?workspace=${id}`,{headers:{Cookie:cookie.a}});b=new WebSocket(`ws://127.0.0.1:${port}/socket?workspace=${id}`,{headers:{Cookie:cookie.b}});const seen=[];b.on('message',raw=>seen.push(JSON.parse(raw)));await Promise.all([once(a,'open'),once(b,'open')]);
 const stale=w.revision;r=await event('a','edit',{start:0,end:1,sequence:'AAA'},stale);w=r.body.workspace;r=await event('b','edit',{start:6,end:8,sequence:'C'},stale);assert.equal(r.status,200);w=r.body.workspace;assert.equal(w.state.sequence,'AAAACCGGC');assert.equal(w.events.at(-1).userId,ub.body.user.id);
 r=await event('b','edit',{start:0,end:2,sequence:'TT'},stale);assert.equal(r.status,409);assert.ok(r.body.workspace);await new Promise(r=>setTimeout(r,80));assert.ok(seen.some(m=>m.type==='event'&&m.event.type==='edit'));a.send(JSON.stringify({type:'cursor',position:2}));await new Promise(r=>setTimeout(r,80));assert.ok(seen.some(m=>m.type==='presence'&&m.peers.some(p=>p.cursor===2)));
 r=await event('a','annotation',{start:1,end:3,label:'Shared motif',color:'#66dfb1'});w=r.body.workspace;assert.equal(w.state.annotations[0].label,'Shared motif');r=await event('b','overlay',{key:'genes',enabled:false});w=r.body.workspace;assert.equal(w.state.overlays.genes,false);
 r=await event('a','restore',{revision:1});w=r.body.workspace;assert.equal(w.state.sequence,'AACCGGTT');assert.equal(w.state.annotations.length,0);assert.equal(w.events.at(-1).type,'restore');const retry=await event('a','restore',{revision:1},w.revision,w.events.at(-1).id);assert.equal(retry.body.workspace.revision,w.revision);
 r=await request('a','/auth/register',{name:'Alice',email:'alice@example.test',password:'strong-test-password'});assert.equal(r.status,200);assert.equal(r.body.user.id,ua.body.user.id);assert.equal(r.body.user.guest,false);const saved=await createWorkspacePersistence({directory:dir}).load();assert.ok(saved.users[ua.body.user.id].passwordHash);assert.ok(!JSON.stringify(saved).includes('strong-test-password'));assert.equal((await request('c','/auth/login',{email:'alice@example.test',password:'wrong'})).status,401);assert.equal((await request('c','/auth/login',{email:'alice@example.test',password:'strong-test-password'})).status,200);assert.equal((await request('c','/workspaces/'+id)).status,200);
 for(const type of ['training','generation'])assert.equal((await event('a',type,{id:'../../outside'})).status,400);
 const optimizer=await request('a','/optimize/metabolic',{metabolites:['a'],product:'out',reactions:[{id:'in',upper:7,stoichiometry:{a:1}},{id:'out',upper:100,stoichiometry:{a:-1}}]});assert.equal(optimizer.body.fluxes.out,7);
 a.close();b.close();await stop();await start();const reopened=await request('a','/workspaces/'+id);assert.equal(reopened.body.revision,w.revision);assert.equal(reopened.body.events.length,w.events.length);assert.equal(reopened.body.state.sequence,'AACCGGTT');await request('a','/auth/logout',{});assert.equal((await request('a','/workspaces/'+id)).status,401);
 }finally{a?.terminate();b?.terminate();await stop();}
});
