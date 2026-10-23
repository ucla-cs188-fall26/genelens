import test from 'node:test';
import assert from 'node:assert/strict';
import {presentWorkspaceActivity} from '../shared/workspace-activity-presentation.js';

test('all four original job lists retain composite identity, recorded source and honest unknown status',()=>{
 const snapshot={status:'current',models:[{id:'same',baseModel:'Model A',status:'training',createdAt:17,owner:'alice',sourceContext:{sequenceRevision:4}}],jobs:[{id:'same',input:{name:'Protein B'},status:'running',cancellation:{status:'unknown'}}],similarity:[{id:'blast',status:'PENDING'}],computations:[{id:'run',action:'research',status:'unconfirmed'}]};
 const before=JSON.stringify(snapshot),view=presentWorkspaceActivity(snapshot);
 assert.deepEqual(view.rows.map(row=>[row.kind,row.id]),[['models','same'],['jobs','same'],['similarity','blast'],['computations','run']]);
 assert.equal(new Set(view.rows.map(row=>row.key)).size,4);
 assert.equal(view.rows[0].label,'Model A');assert.equal(view.rows[0].owner,'alice');assert.equal(view.rows[0].inputRevision,4);assert.equal(view.rows[0].startedAt,null);assert.equal(view.rows[0].createdAt,17);
 assert.equal(view.rows[1].cancellation,'unknown');assert.equal(view.rows[2].status,'PENDING');assert.equal(view.rows[3].status,'unconfirmed');
 assert.equal(JSON.stringify(snapshot),before);assert.ok(view.rows.every(row=>!('percent'in row)));
});
test('absent metadata is unavailable, failed discovery is not an empty-success claim',()=>{
 const view=presentWorkspaceActivity({status:'retrying',error:'offline',models:[{id:'legacy'}],jobs:[],similarity:[],computations:[]});
 assert.equal(view.monitorStatus,'retrying');assert.equal(view.error,'offline');assert.equal(view.rows[0].status,'Unknown');
 assert.equal(view.rows[0].owner,null);assert.equal(view.rows[0].inputRevision,null);assert.equal(view.rows[0].startedAt,null);
 assert.equal(view.rows[0].cancellation,null);assert.equal(view.rows[0].canCancel,false);
});
test('presentation never grants cancellation from a provider status or arbitrary percentage',()=>{
 const view=presentWorkspaceActivity({models:[{id:'m',status:'training',progress:94}],jobs:[{id:'j',status:'running',providerContract:{manifest:{cancellation:{supported:true}}}}],similarity:[],computations:[]});
 assert.ok(view.rows.every(row=>row.canCancel===false));
});
