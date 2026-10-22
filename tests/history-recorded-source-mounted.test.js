import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
import {canonicalHistoryEdit} from '../shared/canonical-history-edit.js';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';

for(const version of ['SIMULATED-release-A',null])test(`recorded edit names its historical working source on both strands (${version??'version unavailable'})`,async()=>{
 const initial=initialState(),loadA={id:'load-A',revision:1,type:'load',payload:{genome:'custom',chrom:'SIMULATED-construct-A',start:100,sequence:'AACCGGTT',source:'SIMULATED',manifest:version?{release:version}:null}},before=applyAction(initial,loadA);
 const edit={id:'edit-A',revision:2,type:'edit',payload:{start:2,end:4,sequence:'T',strand:'-'}};edit.inverse=inverseAction(before,edit);
 const loadB={id:'load-B',revision:3,type:'load',payload:{genome:'custom',chrom:'SIMULATED-construct-B',start:100,sequence:'TTGGCCAA',source:'SIMULATED',manifest:{release:'SIMULATED-release-B'}}},events=[loadA,edit,loadB],current=applyAction(applyAction(before,edit),loadB),original=structuredClone({initial,events,current});
 const comparison=canonicalHistoryEdit({initial,events,eventId:edit.id});
 assert.equal(comparison.status,'ready');assert.equal(comparison.source.chrom,'SIMULATED-construct-A');assert.equal(comparison.source.sourceVersion,version);assert.equal(current.chrom,'SIMULATED-construct-B');assert.deepEqual(comparison.before.workingInterval,{start:102,end:104});
 let navigations=0;const props={historyInitial:initial,events,headRevision:3,historyIndex:null,playing:false,speed:1,diffFrom:0,diff:[],bookmarks:[],bookmarkName:'',onSelectEvent:()=>navigations++};
 await mountedChrome('WorkspaceHistoryPanel',props,async({all,render})=>{
  await act(async()=>all.find(node=>node.props['aria-label']==='Inspect recorded DNA edit edit-A').props.onClick());
  for(const strand of ['+','-']){
   let rows=await render({});const select=rows.find(node=>node.props['aria-label']==='Historical comparison display strand');
   if(strand==='-')await act(async()=>select.props.onChange({target:{value:strand}}));
   rows=await render({});const region=rows.find(node=>node.props['aria-label']==='Recorded DNA edit comparison'),text=chromeText(region);
   assert.ok(region);assert.match(text,/Working bases 103–104/);assert.match(text,strand==='-'?/GG/:/CC/);assert.equal(navigations,0);
   assert.match(text,/Coordinate domain: working construct \(project\)/,'historical coordinates declare their working domain');
   assert.match(text,/Genome: custom/);assert.match(text,/Chromosome: SIMULATED-construct-A/);assert.match(text,/Source: SIMULATED/);
   assert.ok(text.includes('Source version: '+(version??'unavailable')),'historical source version is explicit, never the current source release');
   assert.equal(text.includes('SIMULATED-construct-B'),false);assert.equal(text.includes('SIMULATED-release-B'),false);
  }
 });
 assert.deepEqual({initial,events,current},original);
});
