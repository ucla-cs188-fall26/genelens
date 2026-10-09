import test from 'node:test';import assert from 'node:assert/strict';
import {createSyncPauseStore} from '../src/sync-pause.js';
const a={userId:'actor-a',workspaceId:'work-a'},b={userId:'actor-b',workspaceId:'work-a'};
function fixture(maxEntries=128){
 const values=new Map(),handlers=new Set();let reads=0,failRead=false,failWrite=false;
 const storage={getItem(key){reads++;if(failRead)throw Error('denied');return values.get(key)??null;},setItem(key,value){if(failWrite)throw Error('quota');values.set(key,value);}};
 const eventTarget={addEventListener(type,fn){assert.equal(type,'storage');handlers.add(fn);},removeEventListener(type,fn){handlers.delete(fn);}};
 const service=createSyncPauseStore({storage:()=>storage,eventTarget,maxEntries});
 return {service,values,handlers,storage,get reads(){return reads;},set failRead(value){failRead=value;},set failWrite(value){failWrite=value;},event(key=null){for(const fn of [...handlers])fn({key,storageArea:storage});}};
}
test('actor-scoped durable pause survives recreation; cached dispatch checks do not read storage',()=>{
 const f=fixture();assert.equal(f.service.syncPauseState(null).paused,false);
 const initial=f.service.syncPauseState(a);assert.equal(initial.paused,false);
 for(let i=0;i<100;i++)assert.strictEqual(f.service.syncPauseState(a),initial);
 assert.equal(f.reads,1);f.service.setSyncPaused(a,true);assert.equal(f.service.isSyncPaused(a),true);assert.equal(f.service.isSyncPaused(b),false);
 const restored=createSyncPauseStore({storage:()=>f.storage,eventTarget:null});assert.equal(restored.isSyncPaused(a),true);assert.equal(restored.isSyncPaused(b),false);
 restored.dispose();f.service.dispose();assert.equal(f.handlers.size,0);
});
test('unreadable and corrupt preferences fail closed; explicit choice reports quota memory-only',()=>{
 const f=fixture();f.failRead=true;assert.equal(f.service.syncPauseState(a).paused,true);assert.equal(f.service.syncPauseState(a).persistence,'unavailable');
 f.failRead=false;f.failWrite=true;const choice=f.service.setSyncPaused(a,false);assert.equal(choice.paused,false);assert.equal(choice.persistence,'memory-only');assert.match(choice.error,/reload/);
 assert.strictEqual(f.service.syncPauseState(a),choice);
 f.failWrite=false;f.service.setSyncPaused(a,true);const key=[...f.values.keys()][0];f.values.set(key,'{"paused":false}');f.event(key);assert.equal(f.service.isSyncPaused(a),true);assert.equal(f.service.syncPauseState(a).persistence,'unavailable');
 f.service.setSyncPaused(a,false);assert.equal(f.service.syncPauseState(a).persistence,'durable');f.service.dispose();
});
test('storage events update only cached matching owner; listeners isolated and removable',()=>{
 const f=fixture();f.service.setSyncPaused(a,true);f.service.setSyncPaused(b,true);let calls=0;
 const unsubscribe=f.service.subscribeSyncPause(()=>{calls++;});f.service.subscribeSyncPause(()=>{throw Error('subscriber');});
 const key=[...f.values.keys()][0];f.values.set(key,JSON.stringify({schema:'biolens-sync-pause/1',paused:false}));f.event(key);
 assert.equal(calls,1);assert.equal(f.service.isSyncPaused(a),false);assert.equal(f.service.isSyncPaused(b),true);
 f.event('unrelated');assert.equal(calls,1);unsubscribe();f.service.setSyncPaused(a,true);assert.equal(calls,1);f.service.dispose();
});
test('cache is bounded and never evicts memory-only choices to unpause an owner',()=>{
 const f=fixture(1);f.failWrite=true;f.service.setSyncPaused(a,true);
 assert.equal(f.service.isSyncPaused(b),true);assert.equal(f.service.setSyncPaused(b,false).paused,true);assert.equal(f.service.diagnostics().entries,1);
 assert.equal(f.service.syncPauseState(a).persistence,'memory-only');f.failWrite=false;f.service.setSyncPaused(a,true);
 assert.equal(f.service.isSyncPaused(b),false);assert.equal(f.service.diagnostics().entries,1);assert.equal(f.service.isSyncPaused(a),true);f.service.dispose();
});
test('reentrant subscriber observes final choice and newer choice is not overwritten',()=>{
 const f=fixture();let once=false;f.service.subscribeSyncPause(()=>{if(!once){once=true;assert.equal(f.service.isSyncPaused(a),true);f.service.setSyncPaused(a,false);}});
 f.service.setSyncPaused(a,true);assert.equal(f.service.isSyncPaused(a),false);f.service.dispose();
});
test('deletion and clear preserve memory-only stop; explicit same-owner persisted Resume wins',()=>{
 const f=fixture();f.service.setSyncPaused(a,true);const key=[...f.values.keys()][0];
 f.failWrite=true;f.service.setSyncPaused(a,true);f.values.delete(key);f.event(key);
 assert.equal(f.service.isSyncPaused(a),true);assert.equal(f.service.syncPauseState(a).persistence,'memory-only');
 f.event(null);assert.equal(f.service.isSyncPaused(a),true);
 f.values.set(key,'broken');f.event(key);assert.equal(f.service.isSyncPaused(a),true);assert.equal(f.service.syncPauseState(a).persistence,'unavailable');
 f.values.delete(key);f.event(null);assert.equal(f.service.isSyncPaused(a),true);
 f.values.set(key,JSON.stringify({schema:'biolens-sync-pause/1',paused:false}));f.event(key);
 assert.equal(f.service.isSyncPaused(a),false);assert.equal(f.service.syncPauseState(a).persistence,'durable');f.service.dispose();
});
test('fail-closed unreadable owner cannot be evicted and silently return unpaused',()=>{
 const f=fixture(1);f.failRead=true;assert.equal(f.service.isSyncPaused(a),true);f.failRead=false;
 assert.equal(f.service.isSyncPaused(b),true);assert.equal(f.service.isSyncPaused(a),true);
 assert.equal(f.service.diagnostics().protectedEntries,1);assert.equal(f.service.diagnostics().entries,1);
 f.service.setSyncPaused(a,false);assert.equal(f.service.isSyncPaused(a),false);f.service.dispose();
});
