import test from 'node:test';
import assert from 'node:assert/strict';
import {transcriptContextModels,currentTranscriptModel,currentTranscriptPart,transcriptContextParts} from '../shared/transcript-context.js';
import {transcriptSourceIdentity} from '../shared/transcript-display.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';

function source(){const genes=['A','B'].map(suffix=>({id:`record-${suffix}`,name:'Same gene',start:100,end:614,strand:'-',details:{transcriptModel:{id:`TX-${suffix}`,strand:'-',status:'noncoding',exons:Array.from({length:129},(_,i)=>({start:100+i*4,end:102+i*4}))}},provenance:{source:'SIMULATED',track:'genes',sourceVersion:`release-${suffix}`}}));return [{id:'genes',kind:'genes',source:'SIMULATED',sourceVersion:'catalog-v1',features:genes}];}
test('current transcript membership retains same-name identities versions and complete original parts',()=>{
 const tracks=source(),before=structuredClone(tracks),models=transcriptContextModels(tracks,{min:0,max:800});assert.equal(models.length,2);assert.notEqual(transcriptSourceIdentity(models[0]),transcriptSourceIdentity(models[1]));for(const model of models){const parts=transcriptContextParts(model);assert.equal(parts.length,129);assert.equal(parts[128].sourceRecordKey,transcriptSourceIdentity(model));assert.deepEqual([parts[128].start,parts[128].end],[612,614]);assert.equal(parts[128].strand,'-');assert.equal(currentTranscriptModel(models,parts[128]),model);assert.equal(currentTranscriptPart(models,parts[128]).id,parts[128].id);}assert.deepEqual(tracks,before);
});
test('part routing rejects foreign keys changed intervals removed models and revised source versions',()=>{
 const models=transcriptContextModels(source(),{min:0,max:800}),part=transcriptContextParts(models[0])[128];assert.equal(currentTranscriptPart(models,{...part,sourceRecordKey:'foreign'}),null);assert.equal(currentTranscriptPart(models,{...part,start:611}),null);assert.equal(currentTranscriptPart(models.slice(1),part),null);const newer=models.map(model=>({...model,provenance:{...model.provenance,sourceVersion:'new'}}));assert.equal(currentTranscriptPart(newer,part),null);
});
test('source overlay and locus admission do not invent transcript parts or mutate raw evidence',()=>{
 const tracks=source();assert.deepEqual(transcriptContextModels(tracks,{min:0,max:50}),[]);assert.deepEqual(transcriptContextModels(tracks,{min:0,max:800,overlays:{genes:false}}),[]);const unknown={id:'unknown',name:'No exon metadata',start:100,end:200};assert.equal(transcriptContextParts(unknown).length,0);assert.equal(tracks[0].features.length,2);
});
test('canonical source membership includes exact overflow records but excludes summaries and hidden overview sources',()=>{
 const tracks=source(),[a,b]=tracks[0].features;tracks[0].features=[a,{id:'aggregate',geometry:'summary',start:0,end:800}];tracks[0].overflow=[b];const before=structuredClone(tracks);assert.deepEqual(transcriptContextModels(tracks,{min:0,max:800}).map(model=>model.id),[a.id,b.id]);const overview={track:{id:'overview-source',source:'SIMULATED'},sourceVersion:'overview-v1',genes:[a]};assert.equal(transcriptContextModels([],{min:0,max:800,overview}).length,1);assert.equal(transcriptContextModels([],{min:0,max:800,overview,overlays:{'overview-source':false}}).length,0);assert.equal(transcriptContextModels(tracks,{min:0,max:800,overlays:{genes:false}}).length,0);assert.deepEqual(tracks,before);
});
test('automatic capabilities are inherited from current track and checked for every model and part admission',()=>{
 let current=true;const gate={isCurrent:()=>current,subscribe:()=>()=>{}},tracks=source();tracks[0][AUTOMATIC_PRESENTATION_GATE]=gate;const models=transcriptContextModels(tracks,{min:0,max:800}),part=transcriptContextParts(models[0])[0];assert.equal(part[AUTOMATIC_PRESENTATION_GATE],gate);assert.equal(currentTranscriptModel(models,models[0]),models[0]);current=false;assert.equal(currentTranscriptModel(models,models[0]),null);assert.equal(currentTranscriptPart(models,part),null);
});
