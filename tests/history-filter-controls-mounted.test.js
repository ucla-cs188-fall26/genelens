import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {createModalSession} from '../shared/modal-session.js';

const rows=all=>all.filter(node=>node.type==='button'&&node.props.className!==undefined&&/revision \d/.test(chromeText(node)));
const revision=row=>Number(chromeText(row).match(/revision (\d+)/)[1]);
const props=(initial,events,onSelectEvent=()=>{})=>({open:true,historyInitial:initial,events,headRevision:events.length,historyIndex:null,playing:false,speed:1,readOnly:true,diffFrom:0,diff:[],bookmarks:[],bookmarkName:'',onSelectEvent});
const scope=()=>{const owner={},modal=createModalSession('SIMULATED-history-filter');return {filterOwner:owner,filterOpening:modal.capture(),isCurrentFilterOwner:(expected,opening)=>expected===owner&&modal.isCurrent(opening)};};
function recorded(){
 const initial=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'SIMULATED-filter',start:0,sequence:'AACCGGTT'}}),track={id:'SIMULATED-source',source:'SIMULATED',sourceVersion:'A',label:'SIMULATED signal',type:'bigWig',units:'fixture units',features:[]};
 const event=(revision,type,payload,userId)=>({id:'SIMULATED-event-'+revision,revision,type,payload,userId,userName:userId?'Same recorded name':undefined,time:1700000000000+revision});
 const events=[event(1,'track',track,'SIMULATED-actor-A'),event(2,'view',{center:4},'SIMULATED-actor-B'),event(3,'annotation',{kind:'highlight',start:1,end:3,label:'SIMULATED'},'SIMULATED-actor-A'),event(4,'track',{...track,scaleLock:[-2,2]},'SIMULATED-actor-B'),event(5,'edit',{start:0,end:1,sequence:'T'},'SIMULATED-actor-B'),event(6,'training',{id:'SIMULATED-model',status:'complete'},undefined),event(7,'view',{center:5},'SIMULATED-actor-A')];
 events[6].id=events[1].id;return {initial,events};
}

test('actual default History retains every original occurrence/revision/order before requiring family/actor filters',async()=>{
 const {initial,events}=recorded(),snapshot=structuredClone({initial,events}),selected=[];
 await mountedChrome('WorkspaceHistoryPanel',{...props(initial,events,value=>selected.push(value)),...scope()},async({all,env})=>{
  const current=rows(all);assert.deepEqual(current.map(revision),[7,6,5,4,3,2,1]);for(const row of current)await act(async()=>row.props.onClick());assert.deepEqual(selected,[7,6,5,4,3,2,1]);assert.equal(events[6].id,events[1].id,'original duplicate occurrences are retained');
  assert.ok(env.nativeNodes().find(node=>node.tag==='select'&&node.props['aria-label']==='Filter recorded actions'),'History needs the original S24 event-family filter');
  assert.ok(env.nativeNodes().find(node=>node.tag==='select'&&node.props['aria-label']==='Filter recorded actors'),'History needs the original S24 actor filter');
 });assert.deepEqual({initial,events},snapshot);
});
test('actual full-prefix source-scale label stays tied to original row when filtering same-name actor identities',async()=>{
 const {initial,events}=recorded(),selected=[];
 await mountedChrome('WorkspaceHistoryPanel',{...props(initial,events,value=>selected.push(value)),...scope()},async({all,env,render})=>{
  assert.match(chromeText(rows(all).find(row=>revision(row)===4)),/changed a source scale/,'canonical full-prefix label is correct before filtering');
  const actor=env.nativeNodes().find(node=>node.tag==='select'&&node.props['aria-label']==='Filter recorded actors');assert.ok(actor,'exact actor filter must exist despite equal displayed names');
  await act(async()=>actor.props.onChange({target:{value:'actor:SIMULATED-actor-B'}}));const filtered=rows(await render({}));assert.deepEqual(filtered.map(revision),[5,4,2]);assert.match(chromeText(filtered.find(row=>revision(row)===4)),/changed a source scale/,'do not fold a filtered prefix that omits the source addition');
  await act(async()=>filtered.find(row=>revision(row)===4).props.onClick());assert.deepEqual(selected,[4]);
 });
});
test('actual closed History does not fold and exact comparison still retires when its literal initial owner changes',async()=>{
 const initial=initialState(),load={id:'SIMULATED-load',revision:1,type:'load',payload:{genome:'custom',chrom:'SIMULATED-filter',start:0,sequence:'AACCGGTT'}},edit={id:'SIMULATED-edit',revision:2,type:'edit',payload:{start:2,end:4,sequence:'T'}};edit.inverse=inverseAction(applyAction(initial,load),edit);
 let headerFolds=0,comparisons=0;const events=Object.defineProperties([load,edit],{map:{value:function(...args){headerFolds++;return Array.prototype.map.apply(this,args);}},flatMap:{value:function(...args){comparisons++;return Array.prototype.flatMap.apply(this,args);}}});
 await mountedChrome('WorkspaceHistoryPanel',{...props(initial,events),open:false,...scope()},async({render})=>{
  assert.equal(headerFolds,0);assert.equal(comparisons,0);let all=await render({open:true});assert.equal(headerFolds,1);
  await act(async()=>all.find(node=>node.props['aria-label']==='Inspect recorded DNA edit SIMULATED-edit').props.onClick());assert.equal(comparisons,1);all=await render({});assert.ok(all.some(node=>node.props['aria-label']==='Recorded DNA edit comparison'));
  await render({open:false});assert.equal(headerFolds,1);assert.equal(comparisons,1);all=await render({open:true,historyInitial:structuredClone(initial)});assert.equal(headerFolds,2);assert.equal(comparisons,1,'filter presentation owner cannot revive the old exact comparison');assert.equal(all.some(node=>node.props['aria-label']==='Recorded DNA edit comparison'),false);
 });
});

test('retained current filters survive neutral renders, but older local intent cannot overwrite newer choice',async()=>{
 const {initial,events}=recorded(),owner={},modal=createModalSession('history'),opening=modal.capture();let currentOwner=owner;
 const bound={filterOwner:owner,filterOpening:opening,isCurrentFilterOwner:(expected,ticket)=>currentOwner===expected&&modal.isCurrent(ticket)};
 await mountedChrome('WorkspaceHistoryPanel',{...props(initial,events),...bound},async({env,render})=>{
  const select=label=>env.nativeNodes().find(node=>node.tag==='select'&&node.props['aria-label']===label);
  const retained=select('Filter recorded actions').props.onChange;
  await render({historyInitial:structuredClone(initial),historyIndex:2,playing:true});
  await act(async()=>retained({target:{value:'navigation'}}));
  assert.equal(select('Filter recorded actions').props.value,'navigation','neutral history/display/initial changes do not retire meaningful filter scope');
  await act(async()=>retained({target:{value:'edits'}}));
  assert.equal(select('Filter recorded actions').props.value,'navigation','old local intent cannot overwrite a newer choice');
  const fresh=select('Filter recorded actors').props.onChange;
  currentOwner={};await act(async()=>fresh({target:{value:'actor:SIMULATED-actor-B'}}));
  assert.equal(select('Filter recorded actors').props.value,'all','synchronous owner replacement denies before React');
 });
});

test('closing History retains choices while actual modal intent retires literal old callbacks before reopening',async()=>{
 const {initial,events}=recorded(),owner={},modal=createModalSession('history');
 const bound=()=>({filterOwner:owner,filterOpening:modal.capture(),isCurrentFilterOwner:(expected,ticket)=>expected===owner&&modal.isCurrent(ticket)});
 await mountedChrome('WorkspaceHistoryPanel',{...props(initial,events),...bound()},async({env,render})=>{
  const family=()=>env.nativeNodes().find(node=>node.tag==='select'&&node.props['aria-label']==='Filter recorded actions');
  await act(async()=>family().props.onChange({target:{value:'analysis'}}));const old=family().props.onChange;
  modal.intent();await act(async()=>old({target:{value:'edits'}}));assert.equal(family().props.value,'analysis');
  await render({open:false,...bound()});await render({open:true,...bound()});
  assert.equal(family().props.value,'analysis','same private owner retains filter choice through close/reopen');
  await act(async()=>old({target:{value:'navigation'}}));assert.equal(family().props.value,'analysis');
  await act(async()=>family().props.onChange({target:{value:'edits'}}));assert.equal(family().props.value,'edits');
 });
});

