import test from 'node:test';
import assert from 'node:assert/strict';
import {evidenceLanePage} from '../shared/evidence-lane-pages.js';

test('many evidence sources remain individually reachable with at most three mounted rows',()=>{
  const tracks=Array.from({length:41},(_,index)=>Object.freeze({id:`source-${index}`,visibleCount:index,features:Object.freeze([{id:`record-${index}`}])}));
  Object.freeze(tracks);const visited=[];
  for(let page=0;page<14;page++){
    const result=evidenceLanePage(tracks,[],null,page);assert.ok(result.visible.length<=3);visited.push(...result.visible);
  }
  assert.deepEqual(visited,tracks);assert.equal(new Set(visited).size,41);
  assert.deepEqual(evidenceLanePage(tracks,[],null,100).visible,tracks.slice(39));
});

test('selection and newest pins receive priority without losing source or record identity',()=>{
  const tracks=Array.from({length:12},(_,index)=>({id:`source-${index}`,features:[{id:`record-${index}`}]}));
  const pins=['source-8','missing','source-10','source-8'];
  const result=evidenceLanePage(tracks,pins,'source-5');
  assert.deepEqual(result.visible.map(track=>track.id),['source-5','source-8','source-10']);
  assert.equal(result.ordered.length,tracks.length);assert.equal(new Set(result.ordered).size,tracks.length);
  for(const track of result.ordered)assert.equal(track,tracks.find(original=>original.id===track.id));
  assert.deepEqual(pins,['source-8','missing','source-10','source-8']);
  assert.deepEqual(evidenceLanePage(tracks).visible,tracks.slice(0,3));
  assert.deepEqual(evidenceLanePage([]).visible,[]);
});

test('every retained pin has explicit visibility or absence status without growing geometry budget',()=>{
 const tracks=Array.from({length:8},(_,index)=>({id:'layer-'+index,features:[{id:'record-'+index}]})),pinned=['layer-3','layer-4','layer-5','layer-6','absent'];const result=evidenceLanePage(tracks,pinned,'layer-0');assert.ok(Array.isArray(result.pins),'retained pin visibility statuses are absent');assert.equal(result.visible.length,3);assert.deepEqual(result.pins.map(pin=>pin.id),pinned);assert.deepEqual(result.pins.find(pin=>pin.id==='layer-3'),{id:'layer-3',page:1,visible:false,reason:'another-page'});assert.deepEqual(result.pins.find(pin=>pin.id==='layer-6'),{id:'layer-6',page:0,visible:true,reason:'visible'});assert.deepEqual(result.pins.find(pin=>pin.id==='absent'),{id:'absent',page:null,visible:false,reason:'unavailable'});assert.equal(result.visible[0],tracks[0]);
});
