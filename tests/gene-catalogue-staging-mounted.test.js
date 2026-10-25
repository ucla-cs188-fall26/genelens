import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedSceneEvidence} from './helpers/staged-scene-fixture.js';

const mounted=run=>mountedSceneEvidence(run,{renderer:'GeneStructure'});
const gene=(id,start=5,end=12)=>({id,name:id,start,end,strand:'+',details:{transcriptModel:{id,status:'noncoding',strand:'+',exons:[{start,end}]}}});
const track={id:'genes',kind:'genes',source:'SIMULATED',sourceVersion:'v1',features:[gene('TX')]};

test('actual GeneStructure catalogue is pending before owned work and never reports missing annotation prematurely',()=>mounted(async f=>{
 await f.render({data:{...f.props.data,tracks:[track]}});
 assert.equal(f.transcriptMeshes().length,0,'uncomputed source cannot mount interactive transcript geometry');
 assert.match(f.text(),/Gene annotation: pending/);
 assert.doesNotMatch(f.text(),/No gene annotation returned/);
 await f.scheduler.drain();assert.ok(f.transcriptMeshes().length);assert.doesNotMatch(f.text(),/Gene annotation: pending/);
}));

test('actual GeneStructure view staging retains known context but retires its literal callbacks and raycasts',()=>mounted(async f=>{
 await f.render({data:{...f.props.data,tracks:[track]}});await f.scheduler.drain();
 const old=f.transcriptMeshes()[0];assert.ok(old);const click=old.__r3f.handlers.onClick,raycast=old.raycast,ray=f.instanceRayFor(old);
 await f.render({view:{...f.props.view,center:19}});
 assert.match(f.text(),/Gene annotation: pending/);assert.doesNotMatch(f.text(),/No gene annotation returned/);
 assert.match(f.text(),/Known context/,'known compatible annotation remains explicitly noncurrent');
 click({object:old,stopPropagation(){}});assert.equal(f.selected.length,0);
 const hits=[];raycast.call(old,ray,hits);assert.equal(hits.length,0);
 await f.scheduler.drain();assert.ok(f.transcriptMeshes().length);
}));

test('actual GeneStructure unrelated evidence arrivals reuse ready gene catalogue without pending flash',()=>mounted(async f=>{
 await f.render({data:{...f.props.data,tracks:[track]}});await f.scheduler.drain();
 const current=f.transcriptMeshes()[0];
 await f.render({data:{...f.props.data,tracks:[track,f.a]}});
 assert.doesNotMatch(f.text(),/Gene annotation: pending/);
 assert.equal(f.transcriptMeshes()[0],current);
 await f.scheduler.drain();
}));
