import test from 'node:test';
import assert from 'node:assert/strict';
import {recoveryInventorySummary as summarize} from '../src/recovery-inventory-summary.js';
const known={queued:[],unknown:[],serverConflicts:[],storageStatus:{state:'ready'}};
test('summary distinguishes ready empty, separate nonempty categories and explicit missing server inventory',()=>{
 assert.deepEqual(summarize(known),{state:'ready',originalsComplete:true,queuedCount:0,unknownCount:0,serverCount:0});const mixed=summarize({...known,queued:[{id:'same'}],unknown:[{id:'other'}],serverConflicts:[{id:'same',status:'open'},{id:'closed',status:'resolved'}]});assert.equal(mixed.queuedCount,1);assert.equal(mixed.unknownCount,1);assert.equal(mixed.serverCount,1);assert.equal(Object.hasOwn(mixed,'total'),false);assert.equal(summarize({...known,serverConflicts:undefined}).serverCount,null);
});
test('unrecognized/private failure/journal failure stays partial, never empty unknown',()=>{
 for(const patch of [{hasUnrecognized:true},{storageStatus:{state:'memory-only'}},{storageStatus:{state:'legacy-quarantined'}},{storageStatus:{state:'memory-pressure'}},{journalError:'Unavailable'}]){const value=summarize({...known,...patch});assert.equal(value.state,'partial');assert.equal(value.originalsComplete,false);assert.equal(value.unknownCount,null);}
 assert.equal(summarize({...known,journalError:'Unavailable'}).queuedCount,null);assert.equal(summarize({...known,serverConflicts:[{status:'future'}]}).serverCount,null);
});
test('unavailable owner never reads retained category arrays and cannot publish zero',()=>{
 const denied=new Proxy([],{get(){throw Error('A retired private inventory was read');}}),value=summarize({queued:denied,unknown:denied,serverConflicts:denied,privateReady:false});assert.deepEqual(value,{state:'unavailable',originalsComplete:false,queuedCount:null,unknownCount:null,serverCount:null});
});
