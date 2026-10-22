import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeEvidence} from '../shared/evidence.js';
import {sequenceRevision} from '../shared/coordinate-model.js';
import {featureWorkingRange} from '../shared/feature-working-range.js';
import {createEvidenceRecordCommands} from '../src/workspace-evidence-record-commands.js';

function fixture(strand){
 const original=normalizeEvidence({chrom:'chr1',chromStart:103,chromEnd:103,name:'Canonical point',strand},{assembly:'hg38',chrom:'chr1',track:'remote',family:'interval',format:'bed',sourceVersion:'v1'});
 const track={id:'remote',assembly:'hg38',chrom:'chr1',source:'UCSC',sourceVersion:'v1',features:[original]},state={genome:'hg38',chrom:'chr1',start:100,reference:'ACGTAC',sequence:'ACGTAC',tracks:[track],view:{}};state.sequenceRevision=sequenceRevision(state,'load');
 const feature={...original,track:track.id},work={id:'work',state,revision:0,events:[]},calls=[];
 const commands=createEvidenceRecordCommands({work,user:{id:'actor'},historyIndex:null,documentState:state,displayState:state,sourceTracks:[track],workingStrand:strand,workRef:{current:work},statusIdentity:{current:{userId:'actor'}},loadGeneration:{current:0},readCommittedHistory:()=>null,readSceneCardContext:()=>({}),isCurrentInteraction:()=>true,selectFeature:()=>true,sceneSelectFeature:()=>true,setSelected(){},setPropertiesOpen(){},setRange(){},setReplayView(){},frameWorkingDNA:patch=>calls.push(['frame',patch]),updateView:patch=>calls.push(['view',patch]),navigate:target=>calls.push(['navigate',target]),fail:reason=>calls.push(['error',reason])});
 return {state,feature,track,commands,calls};
}
for(const strand of ['+','-'])test(`canonical normalized non-imported ${strand} boundary resolves exact working range and reference frame`,async()=>{
 const f=fixture(strand),before=structuredClone(f.track);assert.deepEqual(featureWorkingRange(f.feature,{workspaceId:'work',state:f.state}),{start:3,end:3});
 await f.commands.focus(f.feature);assert.deepEqual(f.calls,[['view',{center:103,span:24,sceneLevel:'sequence',geneView:false,camera:null}]]);assert.deepEqual(f.track,before);
});
test('canonical boundary membership rejects altered anchor identity and source declarations',async()=>{
 const f=fixture('+');
 for(const patch of [{anchor:{...f.feature.anchor,start0:104,end0:104}},{anchor:{...f.feature.anchor,assembly:'hg19'}},{anchor:{...f.feature.anchor,contig:'chr2'}},{anchor:{...f.feature.anchor,affinity:'right'}},{anchor:{...f.feature.anchor,kind:'interval'}},{genome:'hg19'},{chrom:'chr2'},{sourceVersion:'replacement'}]){
  assert.equal(featureWorkingRange({...f.feature,...patch},{workspaceId:'work',state:f.state}),null,JSON.stringify(patch));
  f.calls.length=0;await f.commands.focus({...f.feature,...patch});assert.equal(f.calls.some(([kind])=>['frame','view','navigate'].includes(kind)),false,JSON.stringify(patch));
 }
});
