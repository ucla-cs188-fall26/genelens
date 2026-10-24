import test from 'node:test';
import assert from 'node:assert/strict';
import {observeNavigationLongTasks} from '../shared/navigation-long-tasks.js';
function fixture(){let callback,options,disconnected=0,current=true;class Observer{static supportedEntryTypes=['longtask'];constructor(fn){callback=fn;}observe(value){options=value;}disconnect(){disconnected++;}}
 const observation=observeNavigationLongTasks({Observer,isCurrent:()=>current,now:()=>100});return{observation,get options(){return options;},get disconnected(){return disconnected;},retire:()=>{current=false;},emit:entries=>callback({getEntries:()=>entries})};}
test('local long-task aggregate retains only bounded numerical session evidence',()=>{
 const f=fixture(),entry={entryType:'longtask',startTime:110,duration:75,get name(){throw Error('Never read task names');},get attribution(){throw Error('Never read attribution');}};
 assert.deepEqual(f.options,{type:'longtask',buffered:false});f.emit([entry,{entryType:'longtask',startTime:200,duration:50}]);const value=f.observation.snapshot();assert.equal(value.count,2);assert.equal(value.totalDurationMs,125);assert.equal(value.maxDurationMs,75);assert.equal(value.countsAreLowerBounds,true);assert.match(value.scope,/no per-navigation/);assert.equal(JSON.stringify(value).includes('startTime'),false);f.observation.dispose();assert.equal(f.disconnected,1);assert.equal(f.observation.snapshot().count,null);
});
test('pre-window malformed and oversized deliveries never become invented zero-cost or unbounded evidence',()=>{
 const f=fixture();f.emit([{entryType:'longtask',startTime:99,duration:60},{entryType:'longtask',startTime:120,duration:NaN},{entryType:'paint',startTime:120,duration:60}]);assert.equal(f.observation.snapshot().count,0);assert.equal(f.observation.snapshot().discardedEntries,3);
 f.emit(Array.from({length:300},()=>({entryType:'longtask',startTime:200,duration:50})));assert.equal(f.observation.snapshot().count,256);assert.equal(f.observation.snapshot().discardedEntries,47);f.observation.dispose();
});
test('retired callbacks and unsupported or failing observers remain unavailable',()=>{
 const f=fixture();f.retire();f.emit([{entryType:'longtask',startTime:120,duration:60}]);assert.deepEqual(f.observation.snapshot(),{status:'unavailable',count:null});f.observation.dispose();
 for(const Observer of [undefined,class{static supportedEntryTypes=[];},class{static supportedEntryTypes=['longtask'];constructor(){throw Error('private failure');}},class{static supportedEntryTypes=['longtask'];observe(){throw Error('private failure');}disconnect(){}}]){
  const value=observeNavigationLongTasks({Observer,isCurrent:()=>true});assert.equal(value.snapshot().status,'unavailable');assert.equal(JSON.stringify(value.snapshot()).includes('private'),false);value.dispose();
 }
});
test('entry failures retire observation instead of escaping into application work',()=>{
 const f=fixture();assert.doesNotThrow(()=>f.emit([{get entryType(){throw Error('unreadable');}}]));assert.equal(f.observation.snapshot().count,null);assert.equal(f.disconnected,1);f.observation.dispose();
});
