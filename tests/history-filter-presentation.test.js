import test from 'node:test';
import assert from 'node:assert/strict';
import {historyFilterPresentation,filterHistoryRows,historyActorFilterKey,historyActionFilters} from '../shared/history-filter-presentation.js';

test('filter metadata retains exact occurrences/index/order and distinct same-name/reserved actor IDs',()=>{
 const first={id:'repeat',type:'view',userId:'all',userName:'Same'},second={id:'repeat',type:'edit',userId:'B',userName:'Same'},third={type:'training',userId:undefined},events=[first,second,first,third],before=structuredClone(events);
 const data=historyFilterPresentation(events);assert.deepEqual(data.rows.map(row=>row.index),[0,1,2,3]);assert.ok(data.rows[0].event===first&&data.rows[2].event===first,'repeated literal occurrence is not deduplicated');assert.notEqual(data.actors[0].label,data.actors[1].label);assert.equal(historyActorFilterKey('all'),'actor:all');assert.equal(historyActorFilterKey(''),'unavailable');assert.deepEqual(filterHistoryRows(data.rows,{actor:'actor:all'}).map(row=>row.index),[0,2]);assert.deepEqual(filterHistoryRows(data.rows,{actor:'unavailable'}).map(row=>row.index),[3]);assert.deepEqual(events,before);
});
test('known types and mixed nested batch match families once without changing original event',()=>{
 const batch={type:'batch',payload:{actions:[{type:'edit'},{type:'batch',payload:{actions:[{type:'annotation'},{type:'training'}]}}]}},events=[batch,{type:'view'},{type:'future-event'},{type:'generation'}],data=historyFilterPresentation(events);
 assert.deepEqual(data.rows[0].families,['edits','annotations','analysis']);for(const family of ['edits','annotations','analysis'])assert.equal(filterHistoryRows(data.rows,{family}).filter(row=>row.event===batch).length,1);assert.deepEqual(filterHistoryRows(data.rows,{family:'navigation'}).map(row=>row.index),[1]);assert.deepEqual(filterHistoryRows(data.rows,{family:'other'}).map(row=>row.index),[2]);assert.equal(Object.isFrozen(historyActionFilters),true);
});
test('metadata extraction never invokes type/actor/payload accessors or reads DNA/features',()=>{
 let reads=0;const bad=()=>{reads++;throw Error('Forbidden getter');},payload={};Object.defineProperties(payload,{sequence:{get:bad},features:{get:bad}});const known={type:'edit',payload,userId:'A',userName:'Recorded'};const unknown={};for(const key of ['type','userId','userName','payload'])Object.defineProperty(unknown,key,{get:bad});
 const data=historyFilterPresentation([known,unknown]);assert.equal(reads,0);assert.deepEqual(data.rows[0].families,['edits']);assert.equal(data.rows[1].incomplete,true);assert.equal(filterHistoryRows(data.rows,{family:'analysis'}).length,1,'unclassified row remains included rather than falsely excluded');
});
test('bounded deep/wide/cyclic metadata remains present with uncertainty instead of dropping tail matches',()=>{
 const wide={type:'batch',payload:{actions:[...Array.from({length:999},()=>({type:'view'})),{type:'research'}]}},cycle={type:'batch',payload:{actions:[]}};cycle.payload.actions.push(cycle);const data=historyFilterPresentation([wide,cycle]);assert.equal(data.rows.length,2);assert.equal(data.rows[0].incomplete,true);assert.equal(data.rows[1].incomplete,true);assert.equal(filterHistoryRows(data.rows,{family:'analysis'}).length,2,'budget never fabricates absence of a hidden tail family');
});
test('full actor identity is not truncated or normalized and actor labels do not borrow later state',()=>{
 const id='A'.repeat(9000),data=historyFilterPresentation([{type:'view',userId:id,userName:'Originally recorded'},{type:'view',userId:id,userName:'Later recorded name'},{type:'view',userId:'unavailable',userName:'Other'}]);assert.equal(data.actors[0].id,id);assert.equal(data.actors[0].key,'actor:'+id);assert.equal(data.actors[0].name,'Originally recorded');assert.equal(filterHistoryRows(data.rows,{actor:'actor:'+id}).length,2);assert.equal(filterHistoryRows(data.rows,{actor:'unavailable'}).length,0);
});
