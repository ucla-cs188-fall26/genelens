import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {initialState,applyAction} from '../shared/model.js';
import {parseImport} from '../shared/import-format.js';
import {createImportContext,partitionImportedRecords} from '../shared/import-source-context.js';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';

const event=(type,payload,revision)=>({id:`record-${revision}`,type,payload,revision,userName:'Recorded actor',time:1700000000000+revision});
const props=(initial,events,onSelectEvent)=>({historyInitial:initial,events,headRevision:events.length,historyIndex:null,playing:false,speed:1,diffFrom:0,diff:[],bookmarks:[],bookmarkName:'',onSelectEvent});
const eventRows=all=>all.filter(node=>node.type==='button'&&node.props.className!==undefined&&chromeText(node).includes('Recorded actor'));

test('actual track replacement scale receipt is described as a scale change, not a UCSC source addition',async()=>{
 const initial=initialState(),track={id:'SIMULATED-signal',label:'SIMULATED signal',type:'bigWig',source:'SIMULATED',sourceVersion:'A',units:'arbitrary fixture units',features:[]};
 const add=event('track',track,1),before=applyAction(initial,add),scale=event('track',{...track,scaleLock:{min:0,max:7.5}},2),after=applyAction(before,scale),events=[add,scale],snapshot=structuredClone({initial,events,after});
 assert.equal(before.tracks.length,1);assert.equal(after.tracks.length,1);assert.equal(after.sequence,before.sequence);assert.equal(after.tracks[0].source,track.source);assert.deepEqual(after.tracks[0].scaleLock,{min:0,max:7.5});
 const selected=[];
 await mountedChrome('WorkspaceHistoryPanel',props(initial,events,revision=>selected.push(revision)),async({all})=>{
  const rows=eventRows(all);assert.equal(rows.length,2);await act(async()=>rows[0].props.onClick());assert.deepEqual(selected,[2],'the original event row selects its exact recorded revision once');
  assert.match(chromeText(rows[0]),/changed (?:a )?(?:signal |source )?scale/i);assert.doesNotMatch(chromeText(rows[0]),/added|UCSC/);
 });
 assert.deepEqual({initial,events,after},snapshot);
});

test('actual BED import source addition is not falsely attributed to UCSC',async()=>{
 const text='SIMULATED-chr\t0\t4\tSIMULATED interval\t0\t+\n',options={format:'bed',assembly:'custom',name:'SIMULATED BED',contigs:{'SIMULATED-chr':8},minimums:{'SIMULATED-chr':0}},parsed=parseImport(text,options),context=await createImportContext({workspaceId:'SIMULATED-history',revision:0,text,...options}),[track]=partitionImportedRecords(parsed,context,'history-fixture');
 const initial=initialState(),add=event('track',track,1),after=applyAction(initial,add),snapshot=structuredClone({initial,add,after});
 assert.equal(track.source,'User import');assert.equal(after.tracks.length,1);assert.equal(after.tracks[0].features.length,1);assert.equal(after.sequence,initial.sequence);
 await mountedChrome('WorkspaceHistoryPanel',props(initial,[add],()=>{}),async({all})=>{const rows=eventRows(all);assert.equal(rows.length,1);assert.match(chromeText(rows[0]),/added (?:an? )?(?:evidence )?source/i);assert.doesNotMatch(chromeText(rows[0]),/UCSC/);});
 assert.deepEqual({initial,add,after},snapshot);
});

test('canonical recorded training receipt gets a readable recording label without asserting a newly launched computation',async()=>{
 const initial=initialState(),record=event('training',{id:'SIMULATED-model',status:'complete',modelVersion:'SIMULATED-v1'},1),after=applyAction(initial,record),selected=[];
 assert.equal(after.models.length,1);assert.equal(after.sequence,initial.sequence);
 await mountedChrome('WorkspaceHistoryPanel',props(initial,[record],revision=>selected.push(revision)),async({all})=>{const [row]=eventRows(all);assert.ok(row);await act(async()=>row.props.onClick());assert.deepEqual(selected,[1]);assert.match(chromeText(row),/recorded (?:a )?(?:model|training)/i);assert.doesNotMatch(chromeText(row),/ran|launched/);});
});

test('closed History does not fold newly received headers; visible unchanged renders reuse the label memo',async()=>{
 const initial=initialState();let folds=0;
 const counted=events=>Object.defineProperty(events,'map',{value:function(...args){folds++;return Array.prototype.map.apply(this,args);}});
 const first=counted([event('track',{id:'SIMULATED-source',source:'SIMULATED'},1)]);
 await mountedChrome('WorkspaceHistoryPanel',{...props(initial,first,()=>{}),open:false},async({render})=>{
  assert.equal(folds,0,'hidden opening does not fold');await render({});assert.equal(folds,0);
  await render({open:true});assert.equal(folds,1);await render({});assert.equal(folds,1);
  const appended=counted([...first,event('removeTrack',{id:'SIMULATED-source'},2)]);
  await render({open:false,events:appended,headRevision:2});assert.equal(folds,1,'hidden receipt does not fold');
  await render({open:true});assert.equal(folds,2,'explicit reopening folds the current recorded prefix once');
 });
});
