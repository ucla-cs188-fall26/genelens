import test from 'node:test';
import assert from 'node:assert/strict';
import {createActivityOriginalInspector} from '../src/activity-original-inspector.js';

function fixture(){
 const states=[],requests=[],exports=[];const record={id:'same',status:'completed',input:{sequence:'ACGT'},results:{score:2}};
 let context={owner:{},actorId:'a',actorEpoch:{},workspaceId:'w',available:true,snapshot:{models:[record],jobs:[{...record}],similarity:[{...record}],computations:[{id:'run',workspaceId:'w',userId:'a',action:'research',provider:'local-research',status:'completed'}]}};
 let response={...context.snapshot.computations[0],input:{kind:'simulation'},output:{full:'value'}};
 const controller=createActivityOriginalInspector({readContext:()=>context,request:async path=>{requests.push(path);return response;},onState:state=>states.push(state),exportText:(name,raw)=>exports.push({name,raw})});
 return {controller,states,requests,exports,record,get context(){return context;},set context(value){context=value;},set response(value){response=value;}};
}
test('three original snapshot kinds need no provider requests and complete export preserves every field',async()=>{
 const f=fixture();for(const kind of ['models','jobs','similarity']){
  assert.equal(await f.controller.inspect({kind,id:'same'}),true);assert.equal(f.states.at(-1).status,'ready');
  assert.equal(f.controller.exportOriginal(),true);assert.deepEqual(JSON.parse(f.exports.at(-1).raw),f.context.snapshot[kind][0]);
 }assert.deepEqual(f.requests,[]);
 f.record.input.sequence='CHANGED';assert.equal(JSON.parse(f.exports[0].raw).input.sequence,'ACGT');f.controller.dispose();
});
test('computation detail uses exact existing endpoint and rejects every mismatched original identity',async()=>{
 const f=fixture();assert.equal(await f.controller.inspect({kind:'computations',id:'run'}),true);
 assert.deepEqual(f.requests,['/workspaces/w/computation-runs/run']);assert.equal(f.controller.exportOriginal(),true);
 for(const key of ['id','workspaceId','userId','action','provider']){f.response={...f.context.snapshot.computations[0],[key]:'foreign'};
  assert.equal(await f.controller.inspect({kind:'computations',id:'run'}),false);assert.equal(f.controller.exportOriginal(),false);assert.equal(f.states.at(-1).status,'unavailable');}
});
test('duplicate/absent selected identities and unavailable authority refuse before request/export',async()=>{
 const f=fixture();f.context.snapshot.models.push({...f.record});
 assert.equal(await f.controller.inspect({kind:'models',id:'same'}),false);assert.equal(await f.controller.inspect({kind:'jobs',id:'missing'}),false);
 f.context.available=false;assert.equal(await f.controller.inspect({kind:'computations',id:'run'}),false);assert.deepEqual(f.requests,[]);assert.equal(f.controller.exportOriginal(),false);
});
test('held responses cannot revive cleared, retired or ABA owner; request serial protects newer original',async()=>{
 const f=fixture();let release;const pending=new Promise(resolve=>release=resolve);
 const controller=createActivityOriginalInspector({readContext:()=>f.context,request:()=>pending,onState:state=>f.states.push(state),exportText:()=>assert.fail('retired export')});
 const first=controller.inspect({kind:'computations',id:'run'});await controller.inspect({kind:'jobs',id:'same'});
 release({...f.context.snapshot.computations[0]});assert.equal(await first,false);assert.equal(f.states.at(-1).selection.kind,'jobs');
 controller.clear();assert.equal(controller.exportOriginal(),false);
 const owner=f.context.owner;f.context={...f.context,owner:{}};f.context={...f.context,owner};
 controller.dispose();assert.equal(await controller.inspect({kind:'jobs',id:'same'}),false);
});
test('preview is explicitly bounded while full original export remains complete',async()=>{
 const f=fixture();f.record.results={large:'X'.repeat(20000)};
 assert.equal(await f.controller.inspect({kind:'models',id:'same'}),true);const view=f.states.at(-1);
 assert.equal(view.preview.length,8192);assert.equal(view.truncated,true);assert.ok(view.totalCharacters>8192);
 f.controller.exportOriginal();assert.deepEqual(JSON.parse(f.exports[0].raw),f.record);
 f.controller.clear();assert.equal(f.controller.exportOriginal(),false);
});
test('literal old ready-view export cannot borrow a newer original or same-ID reopened capture',async()=>{
 const f=fixture();await f.controller.inspect({kind:'jobs',id:'same'});const old=f.states.at(-1);
 await f.controller.inspect({kind:'jobs',id:'same'});assert.equal(f.controller.exportOriginal(old),false);
 assert.equal(f.controller.exportOriginal(f.states.at(-1)),true);assert.equal(f.exports.length,1);
});
test('failed readonly retrieval has no export or implicit retry, and held clear rejects late output',async()=>{
 const f=fixture();let requests=0,release;
 const controller=createActivityOriginalInspector({readContext:()=>f.context,request:()=>{requests++;return new Promise(resolve=>release=resolve);},onState:value=>f.states.push(value),exportText:()=>assert.fail('cleared export')});
 const pending=controller.inspect({kind:'computations',id:'run'});controller.clear();release({...f.context.snapshot.computations[0],output:{secret:'late'}});
 assert.equal(await pending,false);assert.equal(f.states.at(-1).status,'idle');assert.equal(controller.exportOriginal(),false);assert.equal(requests,1);
 const failed=createActivityOriginalInspector({readContext:()=>f.context,request:()=>{requests++;throw Error('offline');},onState:value=>f.states.push(value),exportText:()=>assert.fail('failed export')});
 assert.equal(await failed.inspect({kind:'computations',id:'run'}),false);assert.equal(f.states.at(-1).message,'offline');assert.equal(failed.exportOriginal(),false);assert.equal(requests,2);
});
