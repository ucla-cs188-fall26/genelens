import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {indexWorkspaceHistory} from '../server/store.js';
import {publicWorkspaceMembers} from '../server/workspace-summary.js';
import {publicGenerationWorkspace} from '../server/generation-recovery-contract.js';
import {captureWorkspaceAck} from '../server/workspace-ack.js';
import {createWorkspacePersistence} from '../server/workspace-persistence.js';
import {initialState,applyAction} from '../shared/model.js';

const source=await fs.readFile(new URL('../server/index.js',import.meta.url),'utf8');
const start=source.indexOf('function data(w) {'),end=source.indexOf('app.get("/api/health"',start);
assert.ok(start>=0&&end>start);
const data=Function('indexWorkspaceHistory','publicUser','db','publicWorkspaceMembers','publicGenerationWorkspace',`${source.slice(start,end)};return data;`)(indexWorkspaceHistory,user=>({id:user.id,name:user.name}),{users:{u:{id:'u',name:'User'}}},publicWorkspaceMembers,publicGenerationWorkspace);
function fixture(){
 const w={id:'A',owner:'u',members:['u'],initial:initialState(),state:initialState(),events:[],revision:0};
 function append(){const event={id:`event-${w.revision+1}`,type:'view',payload:{center:100+w.revision},revision:w.revision+1,userId:'u',time:w.revision+1};w.state=applyAction(w.state,event);w.events.push(event);w.revision++;return event;}
 for(let i=0;i<49;i++)append();indexWorkspaceHistory(w);return {w,append};
}

test('actual public DTO indexes the captured event prefix and revision50 snapshot before save',()=>{
 const {w,append}=fixture();assert.equal(w.presentationEvents.length,49);assert.equal(w.snapshots.length,0);append();
 w.generationRecoveryQuarantines=[{raw:'actor-private-corrupt-journal',receipt:{id:'private'}}];
 const ack=captureWorkspaceAck(w,data);assert.equal(ack.revision,50);assert.deepEqual(ack.presentationEvents,ack.events.map(event=>event.id));assert.deepEqual(ack.documentEvents,[]);assert.equal(ack.snapshots.length,1);assert.equal(ack.snapshots[0].revision,50);assert.deepEqual(ack.snapshots[0].state,ack.state);assert.deepEqual(ack.members,[{id:'u',name:'User'}]);
 assert.equal(Object.hasOwn(ack,'generationRecoveryQuarantines'),false);assert.equal(JSON.stringify(ack).includes('actor-private-corrupt-journal'),false);
 append();indexWorkspaceHistory(w);assert.equal(ack.events.length,50);assert.equal(ack.presentationEvents.length,50);assert.equal(w.presentationEvents.length,51);assert.notEqual(ack.snapshots[0].state,w.snapshots[0].state);
});

test('captured canonical history metadata equals actual writer-covered disk prefix despite a later live event',{timeout:30000},async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-ack-history-'));let hold=false,release,started;
 const gate=new Promise(resolve=>release=resolve),entered=new Promise(resolve=>started=resolve),{w,append}=fixture(),database={users:{},sessions:{},workspaces:{A:w}};
 const io={...fs,open:async(...args)=>{const handle=await fs.open(...args);return {writeFile:(...values)=>handle.writeFile(...values),sync:async()=>{if(hold){started();await gate;}await handle.sync();},close:()=>handle.close()};}};
 const writer=createWorkspacePersistence({directory,getDatabase:()=>database,beforeWorkspaceSave:indexWorkspaceHistory,io});let pending,timer;
 try{
  await writer.load();await writer.save({workspaceIds:['A']});append();const ack=captureWorkspaceAck(w,data);hold=true;pending=writer.save({workspaceIds:['A']});
  await Promise.race([entered,pending.then(()=>{throw Error('Writer completed before expected held barrier');}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('History test writer barrier not reached')),10000);})]);clearTimeout(timer);
  append();indexWorkspaceHistory(w);release();await pending;const disk=(await createWorkspacePersistence({directory}).load()).workspaces.A;
  assert.equal(disk.revision,50);assert.equal(w.revision,51);assert.deepEqual(ack.events,disk.events);assert.deepEqual(ack.documentEvents,disk.documentEvents);assert.deepEqual(ack.presentationEvents,disk.presentationEvents);assert.deepEqual(ack.snapshots,disk.snapshots);assert.equal(ack.presentationEvents.length,50);
 }finally{clearTimeout(timer);release();await Promise.allSettled(pending?[pending]:[]);await fs.rm(directory,{recursive:true,force:true});}
});
