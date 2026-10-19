import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {captureWorkspaceAck,captureEventAck} from '../server/workspace-ack.js';
import {installWorkspaceMutationRoutes,installWorkspaceConflictRoutes} from '../server/workspace-mutation-routes.js';
import {installWorkspaceImportRoutes} from '../server/workspace-document-routes.js';
import {prepareImportedTracks} from '../server/import-tracks.js';
import {createImportContext,customImportBaseline} from '../shared/import-source-context.js';
import {createWorkspacePersistence} from '../server/workspace-persistence.js';
import {initialState,applyAction,inverseAction} from '../shared/model.js';

// Harness deadlock safeguard only; not a product ACK/performance assertion.
async function writerBarrier(started,request,label){
 let timer;try{return await Promise.race([started,request.then(()=>{throw Error(`${label}: request completed without expected writer barrier`);}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(`${label}: harness writer barrier not reached`)),30000);})]);}finally{clearTimeout(timer);}
}

test('full ACK captures detached canonical public DTO including nested scientific fields while compact never reads workspace DTO',()=>{
 const w={id:'A',invite:'secret',revision:1,members:['u'],roles:{u:'owner'},events:[{id:'one',revision:1,payload:{sequence:'AA'}}],state:{sequence:'AA',analyses:[{manifest:{source:'SIMULATED'}}]}},data=value=>({...value,invite:undefined,members:value.members.map(id=>({id,name:'Public'}))}),ack=captureWorkspaceAck(w,data);w.members.push('later');w.roles.u='viewer';w.events.push({id:'two'});w.events[0].payload.sequence='Changed';w.state.analyses[0].manifest.source='Changed';assert.equal(ack.invite,undefined);assert.deepEqual(ack.members,[{id:'u',name:'Public'}]);assert.equal(ack.roles.u,'owner');assert.equal(ack.events.length,1);assert.equal(ack.events[0].payload.sequence,'AA');assert.equal(ack.state.analyses[0].manifest.source,'SIMULATED');const event={id:'one',revision:1,payload:{sequence:'AA'}},compact=captureEventAck(w,event,true,()=>assert.fail('Compact must not construct full DTO'));event.payload.sequence='Changed';assert.deepEqual(compact,{event:{id:'one',revision:1,payload:{sequence:'AA'}},revision:1});
});

test('actual handlers publish only their writer-covered prefix while a distinct later edit remains unsaved',{timeout:90000},async()=>{
 for(const mode of ['new-full','new-compact','retry-full','retry-compact','undo','conflict','import']){
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-ack-prefix-'));let holding=false,syncs=0,beginFirst,beginSecond,releaseFirst,releaseSecond,firstRun,secondRun;
  const firstStarted=new Promise(resolve=>beginFirst=resolve),secondStarted=new Promise(resolve=>beginSecond=resolve),firstGate=new Promise(resolve=>releaseFirst=resolve),secondGate=new Promise(resolve=>releaseSecond=resolve);
  const io={...fs,open:async(...args)=>{const handle=await fs.open(...args);return {writeFile:(...values)=>handle.writeFile(...values),sync:async()=>{if(holding){syncs++;if(syncs===1){beginFirst();await firstGate;}if(syncs===2){beginSecond();await secondGate;}}return handle.sync();},close:()=>handle.close()};}};
  const initial=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'x',start:0,sequence:'ACGT',source:'SIMULATED'}}),w={id:'A',owner:'u',members:['u','collaborator'],roles:{u:'owner',collaborator:'editor'},initial,state:initial,events:[],revision:0,conflicts:[]},database={users:{},sessions:{},workspaces:{A:w}},store=createWorkspacePersistence({directory,getDatabase:()=>database,io}),routes=[],broadcasts=[];
  const data=value=>({...value,invite:undefined,members:value.members.map(id=>({id,name:id}))}),deps={authorize:()=>{},workspace:()=>w,save:scope=>store.save(scope),data,broadcast:(...args)=>broadcasts.push(args),prepareImportedTracks,chromosomes:async()=>assert.fail('Custom import must not fetch provider')},app={post:(route,...handlers)=>routes.push({route,handlers})};installWorkspaceMutationRoutes(app,deps);installWorkspaceConflictRoutes(app,deps);installWorkspaceImportRoutes(app,deps);
  function invoke(suffix,body,actor='u'){const handler=routes.find(route=>route.route.endsWith(suffix)).handlers.at(-1),req={params:{id:'A',conflictId:'c'},body,auth:{userId:actor,user:{id:actor,name:actor,color:'#abc'}}},res={statusCode:200,status(code){this.statusCode=code;return this;},json(value){this.body=value;return this;}};return {res,run:()=>handler(req,res)};}
  const seed=()=>{const event={id:'seed',type:'edit',payload:{start:0,end:0,sequence:'AA'},revision:1,userId:'u',userName:'u',time:1};event.inverse=inverseAction(w.state,event);w.state=applyAction(w.state,event);w.events.push(event);w.revision=1;};
  try{
   await store.load();if(mode.startsWith('retry')||mode==='undo')seed();if(mode==='conflict')w.conflicts.push({id:'c',status:'open',parentRevision:0});await store.save({workspaceIds:['A']});let first;
   if(mode==='undo')first=invoke('/undo',{redo:false});
   else if(mode==='conflict')first=invoke('/resolve',{revision:0,resolution:'apply-reviewed',payload:{start:1,end:2,sequence:'T'}});
   else if(mode==='import'){const text='x\tSIMULATED\tgene\t1\t2\t.\t+\t.\tID=observed',name='SIMULATED actual import',context=await createImportContext({workspaceId:'A',revision:0,assembly:'custom',...customImportBaseline(w.state),format:'gff3',name,text});first=invoke('/import-tracks',{revision:0,format:'gff3',name,text,context});}
   else first=invoke('/events',{id:mode.startsWith('retry')?'seed':'first',revision:0,type:'edit',payload:{start:0,end:0,sequence:'AA'},compact:mode.endsWith('compact')});
   holding=true;firstRun=first.run();await writerBarrier(firstStarted,firstRun,`${mode}: first`);const coveredRevision=w.revision,coveredState=structuredClone(w.state),coveredIds=w.events.map(event=>event.id),second=invoke('/events',{id:'distinct-later',revision:coveredRevision,type:'edit',payload:{start:w.state.sequence.length,end:w.state.sequence.length,sequence:'CC'},compact:true},'collaborator');secondRun=second.run();assert.equal(w.revision,coveredRevision+1);assert.equal(first.res.body,undefined);assert.equal(broadcasts.length,0);releaseFirst();await firstRun;await writerBarrier(secondStarted,secondRun,`${mode}: second`);
   const ack=first.res.body;if(mode.endsWith('compact')){assert.equal(ack.revision,ack.event.revision);assert.equal(ack.revision,mode.startsWith('retry')?1:coveredRevision);assert.equal(ack.workspace,undefined);}else{const snapshot=ack.workspace;assert.equal(snapshot.revision,coveredRevision);assert.deepEqual(snapshot.events.map(event=>event.id),coveredIds);assert.equal(snapshot.state.sequence,coveredState.sequence);assert.deepEqual(snapshot.members,[{id:'u',name:'u'},{id:'collaborator',name:'collaborator'}]);assert.equal(snapshot.roles.collaborator,'editor');}
   assert.ok(broadcasts.every(message=>message[1].revision===message[1].event.revision&&message[1].revision<=coveredRevision));assert.equal(second.res.body,undefined);const disk=await createWorkspacePersistence({directory}).load();assert.equal(disk.workspaces.A.revision,coveredRevision);assert.equal(disk.workspaces.A.state.sequence,coveredState.sequence);releaseSecond();await secondRun;assert.equal(w.state.sequence,coveredState.sequence+'CC');assert.equal(second.res.body.revision,coveredRevision+1);
  }finally{releaseFirst();releaseSecond();await Promise.allSettled([firstRun,secondRun].filter(Boolean));await fs.rm(directory,{recursive:true,force:true});}
 }
});

test('actual model event recorder broadcasts captured event revision rather than later live head',async()=>{
 const source=await fs.readFile(new URL('../server/index.js',import.meta.url),'utf8'),start=source.indexOf('async function recordModelEvent('),end=source.indexOf('installModelRoutes(app,',start);assert.ok(start>=0&&end>start);let release;const broadcasts=[],record=Function('crypto','applyAction','reconcileComputationJob','save','broadcast',`${source.slice(start,end)};return recordModelEvent;`)(globalThis.crypto,applyAction,()=>{},()=>new Promise(resolve=>release=resolve),(...args)=>broadcasts.push(args)),w={id:'A',state:initialState(),events:[],revision:0},pending=record(w,{id:'u',name:'User'},'analysis',{kind:'SIMULATED',result:{source:'original'}});const first=w.events[0],later={id:'later',type:'view',payload:{center:10},revision:2,userId:'u',time:2};w.state=applyAction(w.state,later);w.events.push(later);w.revision=2;release();await pending;assert.equal(broadcasts.length,1);assert.equal(broadcasts[0][1].revision,1);assert.deepEqual(broadcasts[0][1].event,first);assert.notEqual(broadcasts[0][1].event,first);
});
