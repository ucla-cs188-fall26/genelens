import test from 'node:test';
import assert from 'node:assert/strict';
import {createStagedGeneStructure} from '../src/staged-gene-structure.js';
function scheduler(){let serial=0;const tasks=new Map();return {schedule(fn){tasks.set(++serial,fn);return serial;},cancel(id){tasks.delete(id);},get size(){return tasks.size;},step(){const row=tasks.entries().next().value;if(row){tasks.delete(row[0]);row[1]();}},drain(){let count=0;while(tasks.size){assert.ok(++count<10000);this.step();}}};}
const gene=id=>({id,name:id,start:1,end:3,strand:'+',details:{exonStarts:'1,',exonEnds:'3,'}});
function input(owner={}){return {owner,isCurrent:()=>true,state:{genome:'g',chrom:'c',overlays:{}},data:{tracks:[{id:'genes',kind:'genes',features:Array.from({length:12},(_,index)=>gene('G'+index))}]},view:{min:0,max:10,center:5,selected:null}};}

test('source work survives viewport replacement and only the last exact view becomes ready',()=>{
 const clock=scheduler(),reader=createStagedGeneStructure({scheduler:clock,workQuantum:1}),first=input();reader.commit(first);clock.step();
 const next={...first,view:{...first.view,center:6}};reader.commit(next);assert.equal(clock.size,1);clock.drain();
 assert.equal(reader.read(next).status,'ready');assert.equal(reader.read(first).status,'pending');assert.equal(reader.read(first).isCurrent(),false);assert.equal(reader.read(next).genes.length,12);reader.dispose();
});

test('owner/source ABA cancels literal old continuations and never adopts partial private catalogue',()=>{
 const clock=scheduler(),reader=createStagedGeneStructure({scheduler:clock,workQuantum:1}),first=input();reader.commit(first);clock.step();
 const second=input({});second.data.tracks[0].features=[gene('B')];reader.commit(second);clock.drain();assert.deepEqual(reader.read(second).genes.map(row=>row.id),['B']);
 const returned={...first,owner:{}};reader.commit(returned);assert.equal(reader.read(returned).genes.length,0);assert.equal(reader.read(second).isCurrent(),false);clock.drain();assert.equal(reader.read(returned).genes.length,12);reader.dispose();assert.equal(clock.size,0);
});

test('source replacement hides known annotation while view-only staging retains explicit noncurrent context',()=>{
 const clock=scheduler(),reader=createStagedGeneStructure({scheduler:clock,workQuantum:1}),first=input();reader.commit(first);clock.drain();const ready=reader.read(first);assert.equal(ready.isCurrent(),true);
 const moved={...first,view:{...first.view,min:1}};reader.commit(moved);assert.equal(ready.isCurrent(),false);assert.equal(reader.read(moved).genes.length,12);assert.equal(reader.read(moved).status,'pending');
 const replacement={...moved,data:{tracks:[{...first.data.tracks[0],features:[gene('NEW')]}]}};reader.commit(replacement);assert.equal(reader.read(replacement).genes.length,0);clock.drain();assert.equal(reader.read(replacement).genes[0].id,'NEW');reader.dispose();
});

test('retired owner and dispose cancel pending continuations without callback or partial adoption',()=>{
 const clock=scheduler();let live=true,notifications=0;const reader=createStagedGeneStructure({scheduler:clock,workQuantum:1,onChange(){notifications++;}}),value={...input(),isCurrent:()=>live};reader.commit(value);clock.step();live=false;clock.drain();assert.equal(notifications,0);assert.equal(reader.read(value).isCurrent(),false);reader.dispose();assert.equal(clock.size,0);
});

test('observer failure cannot resurrect a retired job or duplicate scheduled catalogue publication',()=>{
 const clock=scheduler();let notifications=0;const reader=createStagedGeneStructure({scheduler:clock,workQuantum:1,onChange(){notifications++;throw Error('observer');}}),value=input();reader.commit(value);clock.drain();assert.equal(notifications,1);reader.commit(value);assert.equal(clock.size,0);assert.equal(reader.read(value).status,'ready');reader.dispose();
});

test('literal ready read never regains authority after view A to B to A before B finishes',()=>{
 const clock=scheduler(),reader=createStagedGeneStructure({scheduler:clock,workQuantum:1}),first=input();
 reader.commit(first);clock.drain();const original=reader.read(first),genes=original.genes;
 assert.equal(original.isCurrent(),true);
 const second={...first,view:{...first.view,center:6}};reader.commit(second);
 assert.equal(original.isCurrent(),false);assert.equal(reader.read(second).genes,genes);
 reader.commit(first);
 assert.equal(original.isCurrent(),false,'old literal read cannot borrow returned A intent');
 const returned=reader.read(first);assert.equal(returned.status,'ready');assert.equal(returned.isCurrent(),true);
 assert.equal(returned.genes,genes,'immutable completed catalogue/result may be reused without reviving old authority');
 assert.equal(clock.size,0);reader.dispose();assert.equal(returned.isCurrent(),false);
});
