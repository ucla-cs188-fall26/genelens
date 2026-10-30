import test from 'node:test';
import assert from 'node:assert/strict';
import {projectEvidenceData} from '../shared/automatic-presentation.js';
import {createAutomaticProjectionReader} from '../shared/automatic-projection-reader.js';
import {initialState,applyAction} from '../shared/model.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {resultLayers} from '../shared/result-layers.js';

async function fixture(genome='custom'){
 const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome,chrom:'fixture',start:100,sequence:'ACGTACGT',tracks:[]}});
 const record={manifest:finishAnalysisRun(await createAnalysisRun({module:'motif',input:{sequence:state.sequence},state,workspaceId:'w'})),result:{hits:[{start:0,end:4,strand:'+',sequence:'ACGT'}]}};
 return {record,context:{sourceData:state,state,historyIndex:null,draftPending:false,workspaceId:'w',analyses:[record],evidenceTracks:[],hasEvidenceIntent:false}};
}

test('projection consumes prepared layers through the exact selected-record/display callback without rebuilding them',async()=>{
 const {record,context}=await fixture(),layers=resultLayers(record,context.state);assert.ok(layers.length);
 const guarded={manifest:record.manifest,get result(){throw Error('The render path must not reconstruct recorded derivatives.');}},calls=[];
 const prepared={...context,analyses:[guarded],readRecordedResultLayers:(selected,state)=>{calls.push([selected,state]);return layers;}};
 const read=createAutomaticProjectionReader(),actual=read(prepared,null);
 assert.deepEqual(actual,projectEvidenceData(context,null));assert.deepEqual(calls,[[guarded,context.state]]);
});

test('an explicitly unavailable recorded layer reader never falls back to the synchronous adapter',async()=>{
 const {context}=await fixture();assert.ok(projectEvidenceData(context,null).tracks.length);
 for(const readRecordedResultLayers of [null,()=>null])assert.deepEqual(projectEvidenceData({...context,readRecordedResultLayers},null).tracks,[]);
});

test('historical and unsaved-draft projections do not read recorded derivatives',async()=>{
 const {context}=await fixture();
 for(const patch of [{historyIndex:0},{draftPending:true}]){
  const data=projectEvidenceData({...context,...patch,readRecordedResultLayers(){throw Error('Suppressed derivative source must not be read.');}},null);
  assert.deepEqual(data.tracks,[]);
 }
});

test('prepared layer currency is reread while original imported/evidence/automatic collision ordering remains exact',async()=>{
 const {record,context}=await fixture('hg38'),layers=resultLayers(record,context.state),id=layers[0].id;
 const imported={id,features:[{start:100,end:101,name:'imported'}]},evidence={id,features:[{start:101,end:102,name:'evidence'}]};
 const sourceData={...context.sourceData,tracks:[imported,{id:'automatic-motifs',features:[]}]};
 const merged={...context,sourceData,hasEvidenceIntent:true,evidenceTracks:[evidence]},source={...context.state,domain:'project'};
 const automatic={owner:'w',source,motifs:{hits:[{id:'automatic',start:2,end:4}],capped:false}};
 let current=layers,calls=0;const read=createAutomaticProjectionReader(),owned={...merged,readRecordedResultLayers(){calls++;return current;}};
 assert.deepEqual(read(owned,automatic),projectEvidenceData(merged,automatic));
 current=null;
 assert.deepEqual(read(owned,automatic),projectEvidenceData({...merged,analyses:[]},automatic));
 assert.equal(calls,2,'a warm automatic cache must not retain a retired recorded layer selection');
});
