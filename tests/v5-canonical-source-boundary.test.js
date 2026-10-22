import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeEvidence} from '../shared/evidence.js';
import {sequenceRevision} from '../shared/coordinate-model.js';
import {featureWorkingRange} from '../shared/feature-working-range.js';
import {createEvidenceRecordCommands} from '../src/workspace-evidence-record-commands.js';

function fixture(strand,{materialized=false}={}){
 const original=normalizeEvidence({chrom:'chr1',chromStart:103,chromEnd:103,name:'Canonical point',strand},{assembly:'hg38',chrom:'chr1',track:'remote',family:'interval',format:'bed',sourceVersion:'v1'});
 const track={id:'remote',assembly:'hg38',chrom:'chr1',source:'UCSC',sourceVersion:'v1',features:[original]},state={genome:'hg38',chrom:'chr1',start:100,reference:'ACGTAC',sequence:'ACGTAC',tracks:[track],view:{}};state.sequenceRevision=sequenceRevision(state,'load');
 if(materialized)state.tracks=[{...track,features:[]}];
 const feature={...original,track:track.id},work={id:'work',state,revision:0,events:[]},calls=[],sourceTracks=[track];
 const commands=createEvidenceRecordCommands({work,user:{id:'actor'},historyIndex:null,documentState:state,displayState:state,sourceTracks,workingStrand:strand,workRef:{current:work},statusIdentity:{current:{userId:'actor'}},loadGeneration:{current:0},readCommittedHistory:()=>null,readSceneCardContext:()=>({}),isCurrentInteraction:()=>true,selectFeature:()=>true,sceneSelectFeature:()=>true,setSelected(){},setPropertiesOpen(){},setRange(){},setReplayView(){},frameWorkingDNA:patch=>calls.push(['frame',patch]),updateView:patch=>calls.push(['view',patch]),navigate:target=>calls.push(['navigate',target]),fail:reason=>calls.push(['error',reason])});
 return {state,feature,track,commands,calls,sourceTracks};
}
for(const strand of ['+','-'])test(`canonical normalized non-imported ${strand} boundary resolves exact working range and reference frame`,async()=>{
 const f=fixture(strand),before=structuredClone(f.track);assert.deepEqual(featureWorkingRange(f.feature,{workspaceId:'work',state:f.state}),{start:3,end:3});
 await f.commands.focus(f.feature);assert.deepEqual(f.calls,[['view',{center:103,span:24,sceneLevel:'sequence',geneView:false,camera:null}]]);assert.deepEqual(f.track,before);
});
for(const strand of ['+','-'])test(`actual App-shaped ${strand} fetched boundary uses materialized tracks, not empty saved intent`,async()=>{
 const f=fixture(strand,{materialized:true});assert.equal(f.state.tracks[0].features.length,0);
 assert.deepEqual(featureWorkingRange(f.feature,{workspaceId:'work',state:f.state,sourceTracks:f.sourceTracks}),{start:3,end:3});
 await f.commands.focus(f.feature);assert.deepEqual(f.calls,[['view',{center:103,span:24,sceneLevel:'sequence',geneView:false,camera:null}]]);assert.equal(f.state.tracks[0].features.length,0);
});
test('materialized current source membership rejects removed, changed and tampered point records',async()=>{
 for(const change of ['removed','anchor','version','tampered']){
  const f=fixture('+',{materialized:true});let feature=f.feature;
  if(change==='removed')f.sourceTracks[0]={...f.track,features:[]};
  if(change==='anchor')f.sourceTracks[0]={...f.track,features:[{...f.track.features[0],anchor:{...f.feature.anchor,affinity:'right'}}]};
  if(change==='version'){f.sourceTracks[0]={...f.track,sourceVersion:'v2'};feature={...feature,sourceVersion:'v1'};}
  if(change==='tampered')feature={...feature,anchor:{...feature.anchor,contig:'chr2'}};
  await f.commands.focus(feature);assert.equal(f.calls.some(([kind])=>['frame','view','navigate'].includes(kind)),false,change);
 }
});
test('canonical boundary membership rejects altered anchor identity and source declarations',async()=>{
 const f=fixture('+');
 for(const patch of [{anchor:{...f.feature.anchor,start0:104,end0:104}},{anchor:{...f.feature.anchor,assembly:'hg19'}},{anchor:{...f.feature.anchor,contig:'chr2'}},{anchor:{...f.feature.anchor,affinity:'right'}},{anchor:{...f.feature.anchor,kind:'interval'}},{genome:'hg19'},{chrom:'chr2'},{sourceVersion:'replacement'}]){
  assert.equal(featureWorkingRange({...f.feature,...patch},{workspaceId:'work',state:f.state}),null,JSON.stringify(patch));
  f.calls.length=0;await f.commands.focus({...f.feature,...patch});assert.equal(f.calls.some(([kind])=>['frame','view','navigate'].includes(kind)),false,JSON.stringify(patch));
 }
});
