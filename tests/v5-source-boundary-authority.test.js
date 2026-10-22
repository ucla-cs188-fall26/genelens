import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeEvidence} from '../shared/evidence.js';
import {partitionImportedRecords,sourceScopedImportedTracks,projectImportedTracks} from '../shared/import-source-context.js';
import {sequenceRevision,reviseSequence} from '../shared/coordinate-model.js';
import {featureWorkingRange} from '../shared/feature-working-range.js';
import {createEvidenceRecordCommands} from '../src/workspace-evidence-record-commands.js';
import {projectSourceBoundary} from '../shared/source-boundary-projection.js';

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
test('retained-neighbor controls distinguish deletion, insertion affinity, ambiguity and unsupported maps',()=>{
 const f=fixture(),revision=f.state.sequenceRevision;assert.equal(projectSourceBoundary(revision,103).start,3);
 assert.equal(projectSourceBoundary(edited(f.state,2,3,'','deleted').sequenceRevision,103),null);
 const inserted=edited(f.state,3,3,'TT','at-boundary').sequenceRevision;assert.equal(projectSourceBoundary(inserted,103).start,3);assert.equal(projectSourceBoundary(inserted,103,'right').start,5);
 assert.equal(projectSourceBoundary({...revision,segments:[...revision.segments,...revision.segments]},103),null);assert.equal(projectSourceBoundary(revision,107),null);assert.equal(projectSourceBoundary(revision,103,'unknown'),null);
});
test('cross-contig open fetches a surrounding window while preserving the exact source boundary',async()=>{
 const f=fixture(),record=normalizeEvidence({chrom:'chr2',chromStart:103,chromEnd:103,name:'Reference boundary'},{assembly:'hg38',chrom:'chr2',track:'remote',family:'interval',format:'bed',sourceVersion:'sha-v1'}),before=structuredClone(record),state={...f.state,genome:'hg38',chrom:'chr1'},work={id:'work',state,revision:0,events:[]},calls=[];
 const commands=createEvidenceRecordCommands({work,user:{id:'actor'},historyIndex:null,documentState:state,displayState:state,workingStrand:'+',workRef:{current:work},statusIdentity:{current:{userId:'actor'}},loadGeneration:{current:0},readCommittedHistory:()=>null,readSceneCardContext:()=>({}),isCurrentInteraction:()=>true,selectFeature:()=>true,sceneSelectFeature:()=>true,setSelected(){},setPropertiesOpen(){},setRange(){},setReplayView(){},frameWorkingDNA:patch=>calls.push(['frame',patch]),updateView:patch=>calls.push(['view',patch]),navigate:target=>calls.push(['navigate',target]),fail:reason=>calls.push(['error',reason])});
 await commands.focus({...record,assembly:'hg38',chrom:'chr2',domain:'reference'});assert.deepEqual(calls,[['navigate',{chrom:'chr2',start:91,end:115}]]);assert.deepEqual(record,before);
});
test('materialized split imported intervals retain saved canonical authority rather than reprojecting fragments',()=>{
 const f=fixture(),original={...f.original,start:101,end:105,anchor:{...f.original.anchor,kind:'interval',start0:101,end0:105}},track={...f.track,features:[original]},loaded={...f.state,tracks:[track]},state=edited(loaded,3,3,'TT','split'),materialized=projectImportedTracks([track],state),before=structuredClone({state,materialized});
 assert.equal(materialized[0].features.length,2);
 for(const [index,fragment]of materialized[0].features.entries()){
  const record={...fragment,track:track.id},expected=index===0?{start:1,end:3}:{start:5,end:7};
  assert.deepEqual(featureWorkingRange(record,{workspaceId:'work',state}),expected,'original raw canonical path must provide a positive control');
  assert.deepEqual(featureWorkingRange(record,{workspaceId:'work',state,sourceTracks:materialized}),expected,'materialized tracks must not become source input again');
  assert.equal(featureWorkingRange({...record,sourceVersion:'stale'},{workspaceId:'work',state,sourceTracks:materialized}),null);
  assert.equal(featureWorkingRange({...record,anchor:{...record.anchor,start0:100}},{workspaceId:'work',state,sourceTracks:materialized}),null);
  assert.equal(featureWorkingRange(record,{workspaceId:'work',state:{...state,tracks:[track,{...track}]},sourceTracks:materialized}),null,'duplicate saved source cannot provide unique import authority');
 }
 assert.deepEqual({state,materialized},before);
});
