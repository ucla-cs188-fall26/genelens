import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';

test('history exact edit inspection is on demand, read-only and retired with its initial document',async()=>{
 const initial=initialState(),load={id:'load',revision:1,type:'load',payload:{genome:'custom',chrom:'history',start:100,sequence:'AACCGGTT',source:'SIMULATED'}},edit={id:'edit',revision:2,type:'edit',payload:{start:2,end:4,sequence:'T',strand:'-'}};edit.inverse=inverseAction(applyAction(initial,load),edit);
 let calls=0;const props={historyInitial:initial,events:[load,edit],headRevision:2,historyIndex:null,playing:false,speed:1,diffFrom:0,diff:[],bookmarks:[],bookmarkName:'',onSelectEvent:()=>calls++};
 await mountedChrome('WorkspaceHistoryPanel',props,async({all,render})=>{
  assert.equal(all.some(node=>node.props['aria-label']==='Recorded DNA edit comparison'),false,'no comparison is materialized merely by showing history');
  const inspect=all.find(node=>node.type==='button'&&node.props['aria-label']==='Inspect recorded DNA edit edit');assert.ok(inspect,'exact recorded operation has a separate inspection route');
  await act(async()=>inspect.props.onClick());let rows=await render({});
  let region=rows.find(node=>node.props['aria-label']==='Recorded DNA edit comparison');assert.ok(region);assert.match(chromeText(region),/CC/);assert.match(chromeText(region),/recorded event/i);assert.match(chromeText(region),/103/);assert.equal(calls,0,'inspection does not replay/navigate or mutate history');
  const strand=rows.find(node=>node.props['aria-label']==='Historical comparison display strand');assert.ok(strand);await act(async()=>strand.props.onChange({target:{value:'-'}}));rows=await render({});region=rows.find(node=>node.props['aria-label']==='Recorded DNA edit comparison');assert.match(chromeText(region),/GG/);
  rows=await render({historyInitial:initialState()});assert.equal(rows.some(node=>node.props['aria-label']==='Recorded DNA edit comparison'),false);
  await act(async()=>inspect.props.onClick());rows=await render({});assert.equal(rows.some(node=>node.props['aria-label']==='Recorded DNA edit comparison'),false,'old document handler cannot resurrect its comparison');assert.equal(calls,0);
 });
});
