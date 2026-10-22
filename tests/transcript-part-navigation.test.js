import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {parseImport} from '../shared/import-format.js';
import {partitionImportedRecords,projectImportedTracks} from '../shared/import-source-context.js';
import {customGeneOverview} from '../shared/custom-gene-overview.js';
import {transcriptContextModels,transcriptContextParts} from '../shared/transcript-context.js';
import {featureWorkingRange,featureInspectionContext} from '../shared/feature-working-range.js';
import {createEvidenceRecordCommands} from '../src/workspace-evidence-record-commands.js';

function fixture(kind){
 const sequence='ACGT'.repeat(200),raw={id:'SIMULATED-TX',name:'SIMULATED transcript',genome:'custom',chrom:'local',start:100,end:614,strand:'+',details:{name:'SIMULATED-TX',exonStarts:Array.from({length:129},(_,i)=>100+i*4),exonEnds:Array.from({length:129},(_,i)=>102+i*4)}};let tracks;
 if(kind==='raw')tracks=[{id:'source',kind:'genes',source:'SIMULATED',sourceVersion:'v1',features:[raw]}];
 else{const text=[['gene','ID=g'],['mRNA','ID=SIMULATED-TX;Parent=g;transcript_version=v1'],...Array.from({length:129},(_,i)=>['exon',`Parent=SIMULATED-TX;ID=exon-${i}`,101+i*4,102+i*4])].map(([type,attributes,start=101,end=614])=>['local','SIMULATED',type,start,end,'.','+','.',attributes].join('\t')).join('\n'),parsed=parseImport(text,{format:'gff3',assembly:'custom',contigs:{local:800},minimums:{local:0}});tracks=partitionImportedRecords(parsed,{assembly:'custom',coordinatePolicy:'declared-assembly',textHash:'SIMULATED-import-sha',name:'SIMULATED imported GFF',format:'gff3'},'dataset');}
 const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'local',start:0,sequence,source:'SIMULATED',tracks}}),projected=projectImportedTracks(state.tracks,state);let model;
 if(kind==='raw')model=transcriptContextModels(projected,{min:0,max:800})[0];
 else if(kind==='projected-import'){const track=projected.find(track=>track.features.some(feature=>feature.details?.transcriptModel));model={...track.features.find(feature=>feature.details?.transcriptModel),transcriptSource:{track:track.id,source:track.source,sourceVersion:track.sourceVersion}};}
 else model=customGeneOverview(state).genes.find(feature=>feature.details?.transcriptModel);
 assert.ok(model);const parts=transcriptContextParts(model);assert.equal(parts.length,129);const part=parts.at(-1);assert.deepEqual([part.start,part.end],[612,614]);assert.equal(part.track,state.tracks[0].id);assert.ok(part.sourceRecordKey);assert.notEqual(part.id,model.id,'actual derived exon identity is not a stored parent transcript ID');
 const work={id:'A',owner:'u',state,revision:0,events:[]},workRef={current:work},identity={current:{userId:'u'}},generation={current:0},frames=[],referenceFrames=[],notices=[],selected=[],input={work,user:{id:'u'},historyIndex:null,documentState:state,displayState:state,sourceTracks:projected,workingStrand:'+',workRef,statusIdentity:identity,loadGeneration:generation,readCommittedHistory:()=>null,readSceneCardContext:()=>({}),isCurrentInteraction:()=>true,selectFeature:feature=>{selected.push(feature);return true;},sceneSelectFeature:feature=>{selected.push(feature);return true;},frameWorkingDNA:patch=>frames.push(patch),updateView:patch=>referenceFrames.push(patch),fail:message=>notices.push(message)};
 return {state,part,model,frames,referenceFrames,notices,selected,workRef,identity,generation,commands:createEvidenceRecordCommands(input)};
}

for(const kind of ['raw','projected-import','custom-overview'])test(`actual ${kind} canonical derived part frames through real evidence commands`,async()=>{
 const f=fixture(kind),before=structuredClone(f.state),context=featureInspectionContext(f.part,{workspaceId:'A',state:f.state});assert.equal(context.status,'available');assert.equal(context.domain,kind==='raw'?'project':'reference','Imported source anchors keep their actual reference domain; not relabeled as working-DNA authority');assert.equal(f.commands.select(f.part,{zoom:false}),true);assert.deepEqual(f.selected,[f.part]);assert.deepEqual(f.frames,[]);assert.deepEqual(f.referenceFrames,[]);assert.deepEqual(f.notices,[]);assert.equal(f.commands.select(f.part,{zoom:true}),true);await new Promise(resolve=>queueMicrotask(resolve));assert.equal(f.selected.length,2);const routed=context.domain==='project'?f.frames:f.referenceFrames,other=context.domain==='project'?f.referenceFrames:f.frames;assert.equal(routed.length,1,`Qualified canonical source part must frame through ${context.domain}; actual source notices: ${f.notices.join('; ')}`);assert.deepEqual(other,[]);assert.equal(routed[0].center,613);assert.equal(routed[0].span,24);assert.deepEqual(f.notices,[]);assert.deepEqual(featureWorkingRange(f.part,{workspaceId:'A',state:f.state}),{start:612,end:614});assert.deepEqual(f.state,before);
});

test('forged part intervals, source keys, versions and source tracks cannot obtain a working target',()=>{
 for(const mutate of [part=>({...part,start:part.start-1}),part=>({...part,end:part.end+1}),part=>({...part,sourceRecordKey:'forged-source'}),part=>({...part,sourceVersion:'forged-version'}),part=>({...part,track:'other-source'}),part=>({...part,id:'forged-part'})]){const f=fixture('raw'),forged=mutate(f.part);assert.equal(featureWorkingRange(forged,{workspaceId:'A',state:f.state}),null);f.commands.select(forged,{zoom:true});assert.deepEqual(f.frames,[]);assert.ok(f.notices.length>0);}
});

test('actual evidence command ownership still rejects retired actor, workspace, generation and changed document',()=>{
 for(const retire of [f=>{f.identity.current={userId:'other'};},f=>{f.workRef.current={...f.workRef.current,id:'B'};},f=>{f.generation.current++;},f=>{f.workRef.current={...f.workRef.current,state:{...f.state}};}]){const f=fixture('raw');retire(f);assert.equal(f.commands.select(f.part,{zoom:true}),false);assert.deepEqual(f.selected,[]);assert.deepEqual(f.frames,[]);}
});
