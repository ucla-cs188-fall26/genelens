import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeEvidence} from '../shared/evidence.js';
import {partitionImportedRecords,sourceScopedImportedTracks,projectImportedTracks} from '../shared/import-source-context.js';
import {sequenceRevision,reviseSequence} from '../shared/coordinate-model.js';
import {featureWorkingRange} from '../shared/feature-working-range.js';
import {createEvidenceRecordCommands} from '../src/workspace-evidence-record-commands.js';

function fixture(position=103){
 const original=normalizeEvidence({chrom:'source',chromStart:position,chromEnd:position,name:'Source boundary'},{assembly:'custom',chrom:'source',track:'input',family:'interval',format:'bed',sourceVersion:'sha-v1'});
 const [track]=partitionImportedRecords({records:[original],warnings:[],sourceConvention:'0-based half-open'},{assembly:'custom',format:'bed',name:'Declared source',textHash:'sha-v1',coordinatePolicy:'declared-assembly'},'dataset');
 const state={genome:'custom',chrom:'source',start:100,sequence:'ACGTAC',reference:'ACGTAC',tracks:[track],view:{center:103,span:24}};state.sequenceRevision=sequenceRevision(state,'load');
 return {original,track,state};
}
function edited(state,start,end,text,id){return {...state,sequence:state.sequence.slice(0,start)+text+state.sequence.slice(end),sequenceRevision:reviseSequence(state,{start,end,sequence:text},id)};}

test('actual source scoping and initial projection retain an explicit zero-width imported anchor',()=>{
 const f=fixture(),before=structuredClone(f.track),scoped=sourceScopedImportedTracks([f.track],f.state)[0],projected=projectImportedTracks([f.track],f.state)[0];
 assert.equal(scoped.features.length,1);assert.equal(projected.features.length,1);assert.equal(projected.features[0].anchor.kind,'boundary');assert.equal(projected.features[0].start,103);assert.equal(projected.features[0].end,103);assert.deepEqual(f.track,before);
});
test('an insertion before retained source boundary moves its display position without changing source identity',()=>{
 const f=fixture(),state=edited(f.state,1,1,'TT','insert'),projected=projectImportedTracks([f.track],state)[0];
 assert.equal(projected.features.length,1);const record=projected.features[0];assert.equal(record.start,105);assert.equal(record.end,105);assert.equal(record.anchor.start0,103);assert.equal(record.anchor.end0,103);assert.deepEqual(featureWorkingRange({...record,track:f.track.id},{workspaceId:'work',state}),{start:5,end:5});
});
test('deletion of attached source base never adopts the new adjacency as the original boundary',()=>{
 const f=fixture(),state=edited(f.state,2,3,'','delete');assert.deepEqual(projectImportedTracks([f.track],state)[0].features,[]);assert.equal(f.original.start,103);assert.equal(f.original.end,103);
});
test('actual evidence command frames an unchanged source boundary without creating interval selection',async()=>{
 const f=fixture(),record={...f.original,track:f.track.id,genome:'custom',chrom:'source'},work={id:'work',state:f.state,revision:0,events:[]},calls=[];
 const commands=createEvidenceRecordCommands({work,user:{id:'actor'},historyIndex:null,documentState:f.state,displayState:f.state,sourceTracks:[f.track],workingStrand:'-',workRef:{current:work},statusIdentity:{current:{userId:'actor'}},loadGeneration:{current:0},readCommittedHistory:()=>null,readSceneCardContext:()=>({}),isCurrentInteraction:()=>true,selectFeature:()=>true,sceneSelectFeature:()=>true,setSelected(){},setPropertiesOpen(){},setRange:range=>calls.push(['range',range]),setReplayView(){},frameWorkingDNA:patch=>calls.push(['frame',patch]),updateView:patch=>calls.push(['view',patch]),navigate:target=>calls.push(['navigate',target]),fail:reason=>calls.push(['error',reason])});
 await commands.focus(record);assert.deepEqual(calls,[['frame',{center:103,span:24,sceneLevel:'sequence',geneView:false,camera:null,strand:'-'}]]);assert.equal(record.start,record.end);assert.equal(record.anchor.kind,'boundary');
});
test('unavailable orientation and deleted targets stay unavailable; interval control still projects',()=>{
 const f=fixture(),reverse={...f.state,sequenceRevision:{...f.state.sequenceRevision,segments:f.state.sequenceRevision.segments.map(segment=>({...segment,orientation:'-'}))}};
 assert.deepEqual(projectImportedTracks([f.track],reverse)[0].features,[]);
 const interval={...f.original,start:102,end:104,anchor:{...f.original.anchor,kind:'interval',start0:102,end0:104}},track={...f.track,features:[interval]};assert.equal(projectImportedTracks([track],f.state)[0].features.length,1);
});
test('source start and terminal boundary retain their existing inward neighbor under outside insertions',()=>{
 for(const [position,at,expected]of [[100,0,102],[106,6,106]]){
  const f=fixture(position),state=edited(f.state,at,at,'TT','outside-'+position),projected=projectImportedTracks([f.track],state)[0];
  assert.equal(projected.features.length,1);assert.equal(projected.features[0].start,expected);assert.equal(projected.features[0].end,expected);assert.equal(projected.features[0].anchor.start0,position);
 }
});
test('duplicate retained source positions cannot provide unique boundary mapping authority',()=>{
 const f=fixture(),segment=f.state.sequenceRevision.segments[0],state={...f.state,sequence:f.state.sequence.repeat(2),sequenceRevision:{...f.state.sequenceRevision,segments:[segment,{...segment,id:'duplicate-source'}]}};
 assert.deepEqual(projectImportedTracks([f.track],state)[0].features,[]);
});
