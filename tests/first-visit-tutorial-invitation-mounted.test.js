import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {tutorialStorageKey,normalizeTutorialProfile} from '../shared/adaptive-tutorial.js';
import {activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
const button=(f,name)=>f.find(n=>n.type==='button'&&text(n).trim()===name);
function memory(){const values=new Map(),writes=[];return {values,writes,getItem:key=>values.get(key)??null,setItem(key,value){writes.push([key,value]);values.set(key,value);}};}
function mount(run,patch={}){const storage=patch.storage||memory();return mountedProviderUI('FirstVisitTutorialInvitation.jsx',{actorId:'a',sessionOwner:{},firstVisit:true,isCurrent:()=>true,onStart(){},...patch,storage},{},f=>run(f,storage));}

test('new invitation offers actual choices without opening, applying, focusing or writing anything',()=>mount(async(f,s)=>{
 assert.ok(button(f,'Choose goals'));assert.ok(button(f,'Not now'));assert.equal(s.writes.length,0);assert.equal(f.all(n=>n.props.autoFocus).length,0);assert.equal(f.all(n=>n.props.role==='dialog').length,0);
}));
test('Not now remembers invitation only and keeps manual-help explanation',()=>mount(async(f,s)=>{
 await f.act(async()=>button(f,'Not now').props.onClick());assert.equal(button(f,'Choose goals'),undefined);assert.equal(s.writes.length,1);assert.notEqual(s.writes[0][0],tutorialStorageKey('a'));assert.equal(JSON.parse(s.writes[0][1]).response,'not-now');assert.equal(s.values.has(tutorialStorageKey('a')),false);
}));
test('successful handoff is once despite reentrant invocation and never saves guide progress',async()=>{
 let calls=0,reenter;await mount(async(f,s)=>{reenter=button(f,'Choose goals').props.onClick;await f.act(async()=>reenter());assert.equal(calls,1);assert.equal(s.writes.length,1);assert.equal(JSON.parse(s.writes[0][1]).response,'opened');assert.equal(s.values.has(tutorialStorageKey('a')),false);},{onStart(){calls++;reenter();}});
});
test('throwing handoff leaves offer available and does not acknowledge opened',()=>mount(async(f,s)=>{
 await f.act(async()=>button(f,'Choose goals').props.onClick());assert.match(text(f.state.tree),/SIMULATED handoff failed/);assert.ok(button(f,'Choose goals'));assert.equal(s.writes.length,0);
},{onStart(){throw Error('SIMULATED handoff failed');}}));
for(const status of ['started','skipped','completed'])test(`saved ${status} profile prevents offer`,async()=>{const s=memory();s.values.set(tutorialStorageKey('a'),JSON.stringify(normalizeTutorialProfile({status,goals:['edit']})));await mount(async f=>assert.equal(button(f,'Choose goals'),undefined),{storage:s});});
test('existing user and each ownership barrier suppress without acknowledging; current idle reveals',()=>mount(async(f,s)=>{
 for(const patch of [{firstVisit:false},{inputActive:true},{gestureActive:true},{composing:true},{dialogOpen:true}]){await f.render({firstVisit:true,inputActive:false,gestureActive:false,composing:false,dialogOpen:false,...patch});assert.equal(button(f,'Choose goals'),undefined);}
 await f.render({dialogOpen:false});assert.ok(button(f,'Choose goals'));assert.equal(s.writes.length,0);
}));
test('profile restore error withholds offer rather than treating failed restore as new',async()=>{const storage=memory();storage.values.set(tutorialStorageKey('a'),'INVALID');await mount(async(f,s)=>{assert.equal(button(f,'Choose goals'),undefined);assert.equal(s.writes.length,0);},{storage});});
test('blocked storage Not now hides offer but leaves session-only notice visible',async()=>{const storage={getItem(){return null;},setItem(){throw Error('SIMULATED storage blocked');}};await mount(async f=>{await f.act(async()=>button(f,'Not now').props.onClick());assert.equal(button(f,'Choose goals'),undefined);assert.match(text(f.state.tree),/session only/i);assert.match(text(f.state.tree),/Help/);},{storage});});
test('retained action is denied after barrier and session ABA without writes',()=>mount(async(f,s)=>{
 const old=button(f,'Not now').props.onClick;await f.render({inputActive:true});await f.act(async()=>old());assert.equal(s.writes.length,0);await f.render({inputActive:false});const owner={};await f.render({sessionOwner:owner});await f.render({sessionOwner:{}});await f.render({sessionOwner:owner});await f.act(async()=>old());assert.equal(s.writes.length,0);
}));
test('actual actor ABA and outer current authority revoke retained handoff',()=>mount(async(f,s)=>{
 let current=true;await f.render({isCurrent:()=>current});const old=button(f,'Choose goals').props.onClick;current=false;await f.act(async()=>old());assert.equal(s.writes.length,0);await f.act(async()=>{activateWorkspaceFieldActor('b');activateWorkspaceFieldActor('a');});current=true;await f.act(async()=>old());assert.equal(s.writes.length,0);
}));
test('held handoff rejects repeated action; owner retirement prevents late opened acknowledgement',async()=>{
 let release,calls=0,pending;const held=new Promise(resolve=>release=resolve);
 await mount(async(f,s)=>{const start=button(f,'Choose goals').props.onClick;await f.act(async()=>{pending=start();});assert.equal(button(f,'Choose goals').props.disabled,true);await f.act(async()=>{start();});assert.equal(calls,1);assert.equal(s.writes.length,0);await f.render({sessionOwner:{}});await f.act(async()=>{release();await pending;});assert.equal(s.writes.length,0);},{onStart(){calls++;return held;}});
});
test('unmounted invitation cannot invoke or persist from literal retained actions',async()=>{
 let old;const storage=memory();let calls=0;await mount(async f=>{old=button(f,'Choose goals').props.onClick;},{storage,onStart(){calls++;}});await old();assert.equal(calls,0);assert.equal(storage.writes.length,0);
});
test('corrupt invitation preference is not guide completion and actor storage remains separate',async()=>{
 const storage=memory();storage.values.set('biolens:tutorial-invitation:v1:a','INVALID');storage.values.set(tutorialStorageKey('b'),JSON.stringify(normalizeTutorialProfile({status:'completed'})));
 await mount(async(f,s)=>{assert.ok(button(f,'Choose goals'));assert.match(text(f.state.tree),/could not be restored/);await f.act(async()=>button(f,'Not now').props.onClick());assert.equal(s.values.has(tutorialStorageKey('a')),false);assert.equal(JSON.parse(s.values.get(tutorialStorageKey('b'))).status,'completed');},{storage});
});
test('StrictMode mounts neither open guide nor persist invitation before explicit current choice',async()=>{
 const storage=memory();let calls=0;await mountedProviderUI('FirstVisitTutorialInvitation.jsx',{actorId:'a',sessionOwner:{},firstVisit:true,isCurrent:()=>true,storage,onStart(){calls++;}},{strictMode:true},async f=>{assert.ok(button(f,'Choose goals'));assert.equal(calls,0);assert.equal(storage.writes.length,0);await f.act(async()=>button(f,'Choose goals').props.onClick());assert.equal(calls,1);assert.equal(storage.writes.length,1);});
});
test('profile created through manual Help after mount is never overwritten by retained invitation',()=>mount(async(f,s)=>{
 const old=button(f,'Not now').props.onClick;s.values.set(tutorialStorageKey('a'),JSON.stringify(normalizeTutorialProfile({status:'started',goals:['edit']})));await f.act(async()=>old());assert.equal(s.writes.length,0);assert.deepEqual(JSON.parse(s.values.get(tutorialStorageKey('a'))).goals,['edit']);
}));
test('session-only Not now is single-use even for retained callbacks when storage stays blocked',async()=>{
 let writes=0,opens=0;const storage={getItem(){return null;},setItem(){writes++;throw Error('SIMULATED blocked');}};
 await mount(async f=>{const dismiss=button(f,'Not now').props.onClick,start=button(f,'Choose goals').props.onClick;await f.act(async()=>{dismiss();dismiss();});await f.act(async()=>{dismiss();await start();});assert.equal(writes,1);assert.equal(opens,0);assert.match(text(f.state.tree),/session only/);},{storage,onStart(){opens++;}});
});
test('manual Help profile arrival retires visible offer after dialog closes without resetting invitation response',()=>mount(async(f,s)=>{
 await f.render({dialogOpen:true});s.values.set(tutorialStorageKey('a'),JSON.stringify(normalizeTutorialProfile({status:'started',goals:['edit']})));await f.render({dialogOpen:false});assert.equal(button(f,'Choose goals'),undefined);assert.equal(s.writes.length,0);
}));
