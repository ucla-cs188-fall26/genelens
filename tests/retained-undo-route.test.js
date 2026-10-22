import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction,inverseAction,replay} from '../shared/model.js';
import {installWorkspaceMutationRoutes} from '../server/workspace-mutation-routes.js';

function originalWorkspace(){
 const initial=initialState(),work={id:'undo-work',owner:'actor-A',roles:{},initial,state:initial,events:[],revision:0};
 for(const input of [
  {id:'load-original',userId:'loader',type:'load',payload:{genome:'custom',chrom:'source-A',start:100,sequence:'AACCGGTT',source:'Custom sequence'}},
  {id:'edit-A',userId:'actor-A',type:'edit',payload:{start:0,end:1,sequence:'T',transactionId:'typing-A',strand:'+'}},
  {id:'edit-B',userId:'actor-A',type:'edit',payload:{start:1,end:2,sequence:'G',transactionId:'typing-B',strand:'+'}}
 ]){
  const event={...input,revision:work.revision+1,inverse:inverseAction(work.state,input)};
  work.state=applyAction(work.state,event);work.events.push(event);work.revision++;
 }
 return work;
}
function body(target='edit-B',id='undo-intent-B'){
 return {id,revision:1,redo:false,payload:{schema:'biolens-undo-intent/1',mode:'undo',targetOperationIds:[target],transactionId:target==='edit-B'?'typing-B':'typing-A',baselineRevision:1,
  source:{genome:'custom',chrom:'source-A',start:100,source:'Custom sequence',sourceVersion:null},display:{strand:'+',selection:{start:1,end:2}}}};
}
function fixture({work=originalWorkspace(),save=async()=>{}}={}){
 const handlers=new Map(),broadcasts=[];
 installWorkspaceMutationRoutes({post:(path,...callbacks)=>handlers.set(path,callbacks.at(-1))},{authorize(){},workspace:()=>work,save,data:value=>structuredClone(value),broadcast:(...args)=>broadcasts.push(args)});
 async function invoke(requestBody,userId='actor-A'){
  const response={statusCode:200,value:undefined,status(code){this.statusCode=code;return this;},json(value){this.value=value;return this;}};
  await handlers.get('/api/workspaces/:id/undo')({params:{id:work.id},body:structuredClone(requestBody),auth:{userId,user:{name:userId,color:'#abc'}}},response);
  return response;
 }
 return {work,broadcasts,invoke};
}

test('legacy acknowledged current undo remains a positive control',async()=>{
 const f=fixture(),response=await f.invoke({redo:false});
 assert.equal(response.statusCode,200);assert.equal(response.value.event.undoOf,'edit-B');
 assert.equal(f.work.state.sequence,'TACCGGTT');assert.equal(f.broadcasts.length,1);
});

test('missing and sparse acknowledged prefix refuses without mutation',async()=>{
 for(const value of [undefined,null]){
  const f=fixture();f.work.events[0]=value;const before=structuredClone(f.work);
  assert.equal((await f.invoke(body())).statusCode,409);assert.deepEqual(f.work,before);
 }
 const f=fixture();delete f.work.events[0];const before=structuredClone(f.work);
 assert.equal((await f.invoke(body())).statusCode,409);assert.deepEqual(f.work,before);
});

test('stored metadata cannot authorize inconsistent inverse targets or mode',async()=>{
 for(const mutate of [event=>{event.undoOf='edit-A';},event=>{event.undoGroup=['edit-A'];},event=>{event.redoOf='edit-B';}]){
  const f=fixture();assert.equal((await f.invoke(body())).statusCode,200);
  mutate(f.work.events.at(-1));const before=structuredClone(f.work);
  assert.equal((await f.invoke(body())).statusCode,409);assert.deepEqual(f.work,before);
 }
});

test('duplicate own-prefix ACK excludes later unsaved live events',async()=>{
 let entered,release;const saving=new Promise(resolve=>{entered=resolve;}),held=new Promise(resolve=>{release=resolve;});
 const f=fixture({save:async()=>{entered();await held;}}),first=f.invoke(body());await saving;
 const later={id:'later-unsaved',type:'view',payload:{center:77},userId:'actor-A',revision:5};
 f.work.events.push(later);f.work.revision=5;f.work.state=applyAction(f.work.state,later);
 const second=f.invoke(body());release();const results=await Promise.all([first,second]);
 for(const response of results){assert.equal(response.statusCode,200);assert.equal(response.value.workspace.revision,4);assert.equal(response.value.workspace.events.length,4);assert.equal(response.value.workspace.events.some(event=>event.id==='later-unsaved'),false);}
});

test('new retained intent never substitutes a newer eligible actor transaction',async()=>{
 const f=fixture(),before=structuredClone(f.work),response=await f.invoke(body('edit-A','intent-A'));
 assert.equal(response.statusCode,409,'conditional target mismatch must refuse, not undo latest edit-B');
 assert.deepEqual(f.work,before);assert.equal(f.broadcasts.length,0);
});

test('same intent delivered concurrently waits for original save and applies exactly one inverse',async()=>{
 let release,entered;const held=new Promise(resolve=>{release=resolve;}),saving=new Promise(resolve=>{entered=resolve;});
 let saves=0;const f=fixture({save:async()=>{saves++;entered();await held;}});let firstDone=false,secondDone=false;
 const first=f.invoke(body()).then(value=>{firstDone=true;return value;});await saving;
 const second=f.invoke(body()).then(value=>{secondDone=true;return value;});
 try{
  await Promise.resolve();assert.equal(firstDone,false);assert.equal(secondDone,false,'event presence is not original durable ACK');
  assert.equal(f.work.events.filter(event=>event.undoOf).length,1,'duplicate must not undo an older transaction');
  assert.equal(saves,1,'duplicate joins ORIGINAL save barrier, not a second potentially earlier write');
 }finally{release();await Promise.allSettled([first,second]);}
 const [a,b]=await Promise.all([first,second]);assert.equal(a.statusCode,200);assert.equal(b.statusCode,200);
 assert.equal(a.value.event.id,'undo-intent-B');assert.deepEqual(b.value.event,a.value.event);
 assert.equal(f.work.state.sequence,'TACCGGTT');
});

test('acknowledged source prefix beyond10000 events remains correct without arbitrary truncation',async()=>{
 const work=originalWorkspace(),load=work.events[0],edits=work.events.slice(1);
 const views=Array.from({length:10001},(_,index)=>({id:`view-${index}`,type:'view',payload:{center:index+1},userId:'other',revision:index+2}));
 work.events=[load,...views,...edits.map((event,index)=>({...event,revision:views.length+index+2}))];work.revision=work.events.length;
 const request=body();request.revision=views.length+1;request.payload.baselineRevision=request.revision;
 const f=fixture({work}),response=await f.invoke(request);assert.equal(response.statusCode,200);assert.equal(response.value.event.id,request.id);assert.equal(f.work.state.sequence,'TACCGGTT');
});

test('intent identity refuses changed metadata and foreign actor instead of another inverse',async()=>{
 const f=fixture();await f.invoke(body());const before=structuredClone(f.work);
 const changed=body();changed.payload.display.strand='-';
 const mismatch=await f.invoke(changed);assert.equal(mismatch.statusCode,409);assert.deepEqual(f.work,before);
 const foreign=await f.invoke(body(),'actor-B');assert.notEqual(foreign.statusCode,200);assert.deepEqual(f.work,before);
});

test('source proof derives acknowledged baseline prefix including load, not current locus',async()=>{
 const f=fixture();const baseline=replay(f.work.initial,f.work.events,1);
 assert.equal(baseline.chrom,'source-A');assert.equal(baseline.sequence,'AACCGGTT');
 const request=body();request.payload.source.chrom='current-but-not-original';
 f.work.state={...f.work.state,chrom:'current-but-not-original'};
 const before=structuredClone(f.work),response=await f.invoke(request);
 assert.equal(response.statusCode,409);assert.deepEqual(f.work,before);
 const missing=fixture();missing.work.events=missing.work.events.filter(event=>event.id!=='load-original');
 const missingBefore=structuredClone(missing.work),absent=await missing.invoke(body());
 assert.equal(absent.statusCode,409,'missing original prefix cannot be replaced with live state');assert.deepEqual(missing.work,missingBefore);
});

test('failed save remains unconfirmed; exact retry and persisted restart never create a second inverse',async()=>{
 let fail=true,durable=originalWorkspace();
 const f=fixture({save:async()=>{if(fail)throw Error('controlled disk failure');durable=structuredClone(f.work);}});
 const first=await f.invoke(body());assert.notEqual(first.statusCode,200);assert.equal(durable.events.length,3);
 fail=false;const retry=await f.invoke(body());assert.equal(retry.statusCode,200);
 assert.equal(retry.value.event.id,'undo-intent-B');assert.equal(f.work.events.filter(event=>event.undoOf).length,1);
 assert.equal(durable.events.filter(event=>event.undoOf).length,1);
 const restarted=fixture({work:structuredClone(durable)}),before=structuredClone(restarted.work);
 const replayed=await restarted.invoke(body());assert.equal(replayed.statusCode,200);assert.equal(replayed.value.event.id,'undo-intent-B');assert.deepEqual(restarted.work,before);
});

test('conditional target requires complete typing group and bounded unique original IDs',async()=>{
 const work=originalWorkspace(),next={id:'edit-C',userId:'actor-A',type:'edit',revision:4,payload:{start:2,end:3,sequence:'T',transactionId:'typing-B',strand:'+'}};
 next.inverse=inverseAction(work.state,next);work.state=applyAction(work.state,next);work.events.push(next);work.revision++;
 const partial=fixture({work:structuredClone(work)}),before=structuredClone(partial.work);
 assert.equal((await partial.invoke(body())).statusCode,409,'one member must not authorize the whole larger group');assert.deepEqual(partial.work,before);
 for(const ids of [[],['edit-B','edit-B'],['missing-original'],Array.from({length:1001},(_,index)=>`id-${index}`)]){
  const f=fixture(),request=body(),original=structuredClone(f.work);request.payload.targetOperationIds=ids;
  const result=await f.invoke(request);assert.ok(result.statusCode>=400);assert.deepEqual(f.work,original);
 }
});
