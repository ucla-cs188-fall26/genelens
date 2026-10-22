import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';

test('hidden history retains inspection intent without replaying or materializing comparisons on new events',async()=>{
 const initial=initialState(),load={id:'load',revision:1,type:'load',payload:{genome:'custom',chrom:'SIMULATED-hidden-history',start:100,sequence:'AACCGGTT',source:'SIMULATED'}},edit={id:'edit',revision:2,type:'edit',payload:{start:2,end:4,sequence:'T'}};edit.inverse=inverseAction(applyAction(initial,load),edit);
 let calls=0;const counted=rows=>Object.defineProperty(rows,'flatMap',{value:function(...args){calls++;return Array.prototype.flatMap.apply(this,args);}}),events=counted([load,edit]);
 const props={open:true,historyInitial:initial,events,headRevision:2,historyIndex:null,playing:false,speed:1,diffFrom:0,diff:[],bookmarks:[],bookmarkName:''};
 await mountedChrome('WorkspaceHistoryPanel',props,async({all,render})=>{
  assert.equal(calls,0,'opening history alone does not compute an exact event');await act(async()=>all.find(n=>n.props['aria-label']==='Inspect recorded DNA edit edit').props.onClick());assert.equal(calls,1,'counter delegates to actual canonicalHistoryEdit flatMap');
  const appended=counted([...events,{id:'view-3',revision:3,type:'view',payload:{center:104}}]);
  let rows=await render({open:false,events:appended,headRevision:3});assert.equal(calls,1,'hidden history must not replay its retained inspection when events change');assert.equal(rows.some(n=>n.props['aria-label']==='Recorded DNA edit comparison'),false,'hidden comparison content is not materialized');
  const more=counted([...appended,{id:'view-4',revision:4,type:'view',payload:{center:105}}]);await render({events:more,headRevision:4});assert.equal(calls,1);
  rows=await render({open:true});assert.equal(calls,2,'reopening explicitly materializes the retained inspection once');assert.equal(rows.some(n=>n.props['aria-label']==='Recorded DNA edit comparison'),true);
  await render({});assert.equal(calls,2,'unchanged visible renders reuse the actual memo');
 });
});
