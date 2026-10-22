import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {parseImport} from '../shared/import-format.js';
import {partitionImportedRecords,projectImportedTracks} from '../shared/import-source-context.js';
import {customGeneOverview} from '../shared/custom-gene-overview.js';
import {transcriptContextModels,transcriptContextParts} from '../shared/transcript-context.js';
import {featureWorkingRange,featureInspectionContext} from '../shared/feature-working-range.js';
import {createEvidenceRecordCommands} from '../src/workspace-evidence-record-commands.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
import {mergeTranscriptDisplayRecords} from '../shared/transcript-presentation.js';

// structuredClone intentionally drops null prototypes used by parsed GFF
// attributes. Preserve source shape AND independent values for this oracle.
function snapshot(value,seen=new Map()){if(!value||typeof value!=='object')return value;if(seen.has(value))return seen.get(value);const copy=Array.isArray(value)?[]:Object.create(Object.getPrototypeOf(value));seen.set(value,copy);for(const key of Reflect.ownKeys(value)){const descriptor=Object.getOwnPropertyDescriptor(value,key);if(Object.hasOwn(descriptor,'value'))descriptor.value=snapshot(descriptor.value,seen);Object.defineProperty(copy,key,descriptor);}return copy;}

function fixture(kind,{strand='+'}={}){
 const sequence='ACGT'.repeat(200),raw={id:'SIMULATED-TX',name:'SIMULATED transcript',genome:'custom',chrom:'local',start:100,end:614,strand,details:{name:'SIMULATED-TX',exonStarts:Array.from({length:129},(_,i)=>100+i*4),exonEnds:Array.from({length:129},(_,i)=>102+i*4)}};let tracks;
 if(kind==='raw')tracks=[{id:'source',kind:'genes',source:'SIMULATED',sourceVersion:'v1',features:[raw]}];
 else{const text=[['gene','ID=g'],['mRNA','ID=SIMULATED-TX;Parent=g;transcript_version=v1'],...Array.from({length:129},(_,i)=>['exon',`Parent=SIMULATED-TX;ID=exon-${i}`,101+i*4,102+i*4])].map(([type,attributes,start=101,end=614])=>['local','SIMULATED',type,start,end,'.',strand,'.',attributes].join('\t')).join('\n'),parsed=parseImport(text,{format:'gff3',assembly:'custom',contigs:{local:800},minimums:{local:0}});tracks=partitionImportedRecords(parsed,{assembly:'custom',coordinatePolicy:'declared-assembly',textHash:'SIMULATED-import-sha',name:'SIMULATED imported GFF',format:'gff3'},'dataset');}
 const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'local',start:0,sequence,source:'SIMULATED',tracks}}),projected=projectImportedTracks(state.tracks,state);let model;
 if(kind==='raw')model=transcriptContextModels(projected,{min:0,max:800})[0];
 else if(kind==='projected-import'){const track=projected.find(track=>track.features.some(feature=>feature.details?.transcriptModel));model={...track.features.find(feature=>feature.details?.transcriptModel),transcriptSource:{track:track.id,source:track.source,sourceVersion:track.sourceVersion}};}
 else model=customGeneOverview(state).genes.find(feature=>feature.details?.transcriptModel);
 assert.ok(model);const parts=transcriptContextParts(model);assert.equal(parts.length,129);const part=parts.at(-1);assert.deepEqual([part.start,part.end],[612,614]);assert.equal(part.track,state.tracks[0].id);assert.ok(part.sourceRecordKey);assert.notEqual(part.id,model.id,'actual derived exon identity is not a stored parent transcript ID');
 const work={id:'A',owner:'u',state,revision:0,events:[]},workRef={current:work},identity={current:{userId:'u'}},generation={current:0},frames=[],referenceFrames=[],notices=[],selected=[],input={work,user:{id:'u'},historyIndex:null,documentState:state,displayState:state,sourceTracks:projected,workingStrand:'+',workRef,statusIdentity:identity,loadGeneration:generation,readCommittedHistory:()=>null,readSceneCardContext:()=>({}),isCurrentInteraction:()=>true,selectFeature:feature=>{selected.push(feature);return true;},sceneSelectFeature:feature=>{selected.push(feature);return true;},frameWorkingDNA:patch=>frames.push(patch),updateView:patch=>referenceFrames.push(patch),fail:message=>notices.push(message)};
 return {state,part,model,frames,referenceFrames,notices,selected,workRef,identity,generation,commands:createEvidenceRecordCommands(input)};
}

for(const kind of ['raw','projected-import','custom-overview'])test(`actual ${kind} canonical derived part frames through real evidence commands`,async()=>{
 const f=fixture(kind),before=snapshot(f.state),context=featureInspectionContext(f.part,{workspaceId:'A',state:f.state});assert.equal(context.status,'available');assert.equal(context.domain,kind==='raw'?'project':'reference','Imported source anchors keep their actual reference domain; not relabeled as working-DNA authority');assert.equal(f.commands.select(f.part,{zoom:false}),true);assert.deepEqual(f.selected,[f.part]);assert.deepEqual(f.frames,[]);assert.deepEqual(f.referenceFrames,[]);assert.deepEqual(f.notices,[]);assert.equal(f.commands.select(f.part,{zoom:true}),true);await new Promise(resolve=>queueMicrotask(resolve));assert.equal(f.selected.length,2);const routed=context.domain==='project'?f.frames:f.referenceFrames,other=context.domain==='project'?f.referenceFrames:f.frames;assert.equal(routed.length,1,`Qualified canonical source part must frame through ${context.domain}; actual source notices: ${f.notices.join('; ')}`);assert.deepEqual(other,[]);assert.equal(routed[0].center,613);assert.equal(routed[0].span,24);assert.deepEqual(f.notices,[]);assert.deepEqual(featureWorkingRange(f.part,{workspaceId:'A',state:f.state}),{start:612,end:614});assert.deepEqual(f.state,before);
});

test('forged part intervals, source keys, versions and source tracks cannot obtain a working target',()=>{
 for(const mutate of [part=>({...part,start:part.start-1}),part=>({...part,end:part.end+1}),part=>({...part,sourceRecordKey:'forged-source'}),part=>({...part,sourceVersion:'forged-version'}),part=>({...part,track:'other-source'}),part=>({...part,id:'forged-part'})]){const f=fixture('raw'),forged=mutate(f.part);assert.equal(featureWorkingRange(forged,{workspaceId:'A',state:f.state}),null);f.commands.select(forged,{zoom:true});assert.deepEqual(f.frames,[]);assert.ok(f.notices.length>0);}
});

test('actual evidence command ownership still rejects retired actor, workspace, generation and changed document',()=>{
 for(const retire of [f=>{f.identity.current={userId:'other'};},f=>{f.workRef.current={...f.workRef.current,id:'B'};},f=>{f.generation.current++;},f=>{f.workRef.current={...f.workRef.current,state:{...f.state}};}]){const f=fixture('raw');retire(f);assert.equal(f.commands.select(f.part,{zoom:true}),false);assert.deepEqual(f.selected,[]);assert.deepEqual(f.frames,[]);}
});

for(const kind of ['raw','projected-import','custom-overview'])test(`canonical ${kind} negative gene strand remains a legitimate working target`,()=>{const f=fixture(kind,{strand:'-'});assert.equal(f.part.strand,'-');assert.deepEqual(featureWorkingRange(f.part,{workspaceId:'A',state:f.state}),{start:612,end:614});});

function importedParts(state){const track=projectImportedTracks(state.tracks,state).find(track=>track.features.some(feature=>feature.details?.transcriptModel)),models=mergeTranscriptDisplayRecords(track.features.filter(feature=>feature.details?.transcriptModel).map(feature=>({...feature,start:feature.recordStart??feature.start,end:feature.recordEnd??feature.end,transcriptSource:{track:track.id,source:track.source,sourceVersion:track.sourceVersion}})));assert.equal(models.length,1);return transcriptContextParts(models[0]);}
test('edited imported parts bind only current projected fragments and never fill inserted or deleted bases',()=>{
 const f=fixture('projected-import'),inserted=applyAction(f.state,{id:'before',type:'edit',payload:{start:50,end:50,sequence:'AA'}}),shifted=importedParts(inserted).at(-1);assert.deepEqual([shifted.start,shifted.end],[614,616]);assert.deepEqual(featureWorkingRange(shifted,{workspaceId:'A',state:inserted}),{start:614,end:616});assert.equal(featureWorkingRange(f.part,{workspaceId:'A',state:inserted}),null);
 const deleted=applyAction(f.state,{id:'remove',type:'edit',payload:{start:612,end:614,sequence:''}});assert.equal(featureWorkingRange(f.part,{workspaceId:'A',state:deleted}),null);
 const split=applyAction(f.state,{id:'inside',type:'edit',payload:{start:613,end:613,sequence:'AA'}}),pieces=importedParts(split).filter(part=>part.details.sourceSegment.start===612);assert.deepEqual(pieces.map(part=>[part.start,part.end]),[[612,613],[615,616]]);assert.equal(featureWorkingRange(f.part,{workspaceId:'A',state:split}),null);for(const part of pieces)assert.deepEqual(featureWorkingRange(part,{workspaceId:'A',state:split}),{start:part.start,end:part.end});
});

test('current canonical reconstruction rejects foreign, stale, forged anchor/domain, ambiguous and nontranscript sources',()=>{
 const f=fixture('raw'),resolve=(part,state=f.state)=>featureWorkingRange(part,{workspaceId:'A',state});for(const changed of [{...f.state,genome:'hg38'},{...f.state,chrom:'other'},{...f.state,tracks:[{...f.state.tracks[0],sourceVersion:'new-version'}]},{...f.state,tracks:[f.state.tracks[0],f.state.tracks[0]]},{...f.state,tracks:[{...f.state.tracks[0],features:[...f.state.tracks[0].features,...f.state.tracks[0].features]}]},{...f.state,tracks:[{...f.state.tracks[0],kind:'custom'}]}])assert.equal(resolve(f.part,changed),null);
 for(const forged of [{...f.part,mappingStatus:'stale'},{...f.part,mappingStatus:'deleted-target'},{...f.part,strand:'-'},{...f.part,domain:'reference'},{...f.part,anchor:{domain:'reference',assembly:'custom',contig:'local',start:612,end:614}},{...f.part,details:{...f.part.details,sourceSegment:{start:611,end:614}}},{...f.part,mappedSegments:[{start:612,end:613},{start:615,end:616}]}])assert.equal(resolve(forged),null);
 const imported=fixture('projected-import');assert.equal(featureWorkingRange({...imported.part,anchor:{...imported.part.anchor,start:611,start0:611}},{workspaceId:'A',state:imported.state}),null);
});

test('legacy singleton source records retain current canonical raw and overview part resolution without throwing',()=>{
 const raw=fixture('raw'),state={...raw.state,tracks:[{...raw.state.tracks[0],features:raw.state.tracks[0].features[0]}]};assert.deepEqual(featureWorkingRange(raw.part,{workspaceId:'A',state}),{start:612,end:614});
 const imported=fixture('custom-overview'),track=imported.state.tracks[0],record=track.features.find(record=>record.details?.transcriptModel),singleton={...imported.state,tracks:[{...track,features:record}]},model=customGeneOverview(singleton).genes.find(record=>record.details?.transcriptModel),part=transcriptContextParts(model).at(-1);assert.deepEqual(featureWorkingRange(part,{workspaceId:'A',state:singleton}),{start:612,end:614});
});

test('fresh source capability remains authoritative even when a supplied part omits its gate',()=>{
 for(const kind of ['raw','projected-import','custom-overview'])for(const level of ['track','record']){const f=fixture(kind);let live=true;const gate={isCurrent:()=>live},track={...f.state.tracks[0]},state={...f.state,tracks:[track]};if(level==='track')track[AUTOMATIC_PRESENTATION_GATE]=gate;else track.features=track.features.map(record=>({...record,[AUTOMATIC_PRESENTATION_GATE]:gate}));
  assert.deepEqual(featureWorkingRange(f.part,{workspaceId:'A',state}),{start:612,end:614},`${kind} current ${level} capability still permits its exact part`);live=false;assert.equal(featureWorkingRange(f.part,{workspaceId:'A',state}),null,`${kind} revoked ${level} capability rejects without a rerender or child gate`);
 }
 const f=fixture('raw');assert.equal(featureWorkingRange({...f.part,[AUTOMATIC_PRESENTATION_GATE]:{isCurrent:()=>false}},{workspaceId:'A',state:f.state}),null,'a supplied retired capability is not erased by reconstruction');
});
