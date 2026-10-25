import test from 'node:test';
import assert from 'node:assert/strict';
import {createStagedTranscriptParts} from '../src/staged-transcript-parts.js';
import {transcriptContextModels,transcriptContextParts,currentTranscriptModel,currentTranscriptPart} from '../shared/transcript-context.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
import {geneExons} from '../shared/gene-annotation.js';
import {originalTranscriptDisplay} from './helpers/canonical-transcript-original.js';
const model=(id,count=2)=>({id,name:id,start:0,end:count*10+5,strand:'-',transcriptSource:{track:'genes',source:'SIMULATED',sourceVersion:'v1'},details:{transcriptModel:{id,status:'noncoding',strand:'-',exons:Array.from({length:count},(_,index)=>({start:index*10,end:index*10+5})),cdsSegments:[],stopCodonSegments:[]}}});
function scheduler(){let serial=0;const tasks=new Map();return {schedule(fn){tasks.set(++serial,fn);return serial;},cancel(id){tasks.delete(id);},get size(){return tasks.size;},step(){const row=tasks.entries().next().value;if(row){tasks.delete(row[0]);row[1]();}},drain(){let steps=0;while(tasks.size){assert.ok(++steps<100000);this.step();}}};}
const input=(models,displayed=[models[0]])=>({owner:{},sourceOwner:{},models,sourceModels:models,displayed,min:0,max:100000,isCurrent:()=>true});

test('selected parts publish exact full records before unrelated counts; pending full total is null, never zero',()=>{
 const clock=scheduler(),models=[model('selected'),model('other',129)],value=input(models),reader=createStagedTranscriptParts({scheduler:clock,workQuantum:1});reader.commit(value);
 let snapshot=reader.read(value);assert.equal(snapshot.counts,null);assert.equal(snapshot.sections[0].status,'pending');
 let reached=false;for(let i=0;i<100000;i++){clock.step();snapshot=reader.read(value);if(snapshot.sections[0].status==='ready'&&snapshot.counts===null){reached=true;break;}}
 assert.ok(reached);assert.deepEqual(snapshot.sections[0].parts,transcriptContextParts(models[0]));assert.deepEqual(snapshot.currentPart(snapshot.sections[0].parts[0]),currentTranscriptPart(models,snapshot.sections[0].parts[0]));
 clock.drain();snapshot=reader.read(value);assert.deepEqual(snapshot.counts,{models:2,displayedModels:1,parts:131,geometryParts:2});assert.equal(clock.size,0);reader.dispose();
});

test('prepared current part/model validation matches original exact fields, scientific retirement and reentrant owner guard',()=>{
 const clock=scheduler(),models=[model('selected')],value=input(models),reader=createStagedTranscriptParts({scheduler:clock,workQuantum:1});reader.commit(value);clock.drain();const snapshot=reader.read(value),part=snapshot.sections[0].parts[0];
 assert.equal(snapshot.currentModel(models[0]),currentTranscriptModel(models,models[0]));assert.deepEqual(snapshot.currentPart(part),currentTranscriptPart(models,part));
 for(const changed of [{...part,id:'forged'},{...part,start:part.start+1},{...part,end:part.end+1},{...part,sourceRecordKey:'forged'},{...part,sourceVersion:'other'}])assert.equal(snapshot.currentPart(changed),currentTranscriptPart(models,changed));
 let live=true;const current={...value,isCurrent:()=>live};reader.commit(current);const active=reader.read(current);live=false;assert.equal(active.currentPart(part),null);reader.dispose();
});

test('read authority never revives across same-source view and actor/source ABA and all scheduled work is owned',()=>{
 const clock=scheduler(),models=[model('selected',129)],value=input(models),reader=createStagedTranscriptParts({scheduler:clock,workQuantum:1});reader.commit(value);clock.drain();const original=reader.read(value),part=original.sections[0].parts[0];
 const moved={...value,min:1};reader.commit(moved);assert.equal(original.currentPart(part),null);reader.commit(value);clock.drain();assert.equal(original.currentPart(part),null);assert.ok(reader.read(value).currentPart(part));
 const other={...value,owner:{},sourceOwner:{}};reader.commit(other);assert.equal(reader.read(other).counts,null);reader.dispose();assert.equal(clock.size,0);assert.equal(reader.read(other).currentPart(part),null);
});

test('changing selected model priority never retains every unrelated full part array and does not publish stale partial counts',()=>{
 const clock=scheduler(),models=[model('A'),model('B',129),model('C',17)],value=input(models),reader=createStagedTranscriptParts({scheduler:clock,workQuantum:1});reader.commit(value);clock.drain();const old=reader.read(value),next={...value,displayed:[models[1]]};
 reader.commit(next);assert.equal(old.currentPart(old.sections[0].parts[0]),null);clock.drain();const current=reader.read(next);assert.deepEqual(current.sections[0].parts,transcriptContextParts(models[1]));assert.equal(current.currentPart(transcriptContextParts(models[0])[0]),null,'unselected part array/index is not an unlimited retained cache');assert.equal(current.counts.parts,148);reader.dispose();
});

test('prepared action validation does not reconstruct exon parts and rechecks reentrant scientific retirement',()=>{
 const clock=scheduler(),record=model('A',129),exons=record.details.transcriptModel.exons;let reads=0,live=true,armed=false;
 Object.defineProperty(record.details.transcriptModel,'exons',{get(){reads++;return exons;}});
 record[AUTOMATIC_PRESENTATION_GATE]={isCurrent(){if(armed)live=false;return true;}};
 const value={...input([record]),isCurrent:()=>live},reader=createStagedTranscriptParts({scheduler:clock,workQuantum:1});reader.commit(value);clock.drain();const snapshot=reader.read(value),part=snapshot.sections[0].parts[0],before=reads;
 assert.ok(snapshot.currentPart(part));assert.equal(reads,before,'action membership lookup must not parse/rebuild exons');
 armed=true;assert.equal(snapshot.currentPart(part),null);reader.dispose();
});

test('unrelated count completions do not publish per-model render churn; invalid displayed ownership fails closed',()=>{
 const clock=scheduler(),models=[model('selected'),...Array.from({length:20},(_,index)=>model('other'+index))],value=input(models);let notifications=0;
 const reader=createStagedTranscriptParts({scheduler:clock,workQuantum:1,onChange(){notifications++;}});reader.commit(value);clock.drain();assert.equal(notifications,3,'view ready, selected ready, complete total only');
 const invalid={...value,displayed:[model('foreign')]};reader.commit(invalid);clock.drain();assert.equal(reader.read(invalid).status,'unavailable');assert.equal(reader.read(invalid).counts,null);reader.dispose();
});

test('read cannot borrow committed preparation for an uncommitted different source owner with identical models',()=>{
 const clock=scheduler(),models=[model('A')],value=input(models),reader=createStagedTranscriptParts({scheduler:clock,workQuantum:1});reader.commit(value);clock.drain();const ready=reader.read(value),part=ready.sections[0].parts[0];
 for(const different of [{...value,sourceOwner:{}},{...value,sourceModels:[...models]}]){const uncommitted=reader.read(different);assert.equal(uncommitted.status,'pending');assert.equal(uncommitted.counts,null);assert.equal(uncommitted.currentPart(part),null);assert.equal(ready.isCurrent(),true);}reader.dispose();
});

test('actual canonical producer and separate scene display wrappers retain original presentation and canonical action outputs',()=>{
 const clock=scheduler(),raw=model('A'),track={id:'genes',kind:'genes',source:'SIMULATED',sourceVersion:'v1',features:[raw]},models=transcriptContextModels([track],{min:0,max:1000}),displayed={...raw,transcriptSource:{track:'genes',source:'SIMULATED',sourceVersion:'v1'}},value=input(models,[displayed]);
 assert.notEqual(displayed,models[0]);const reader=createStagedTranscriptParts({scheduler:clock,workQuantum:1});reader.commit(value);clock.drain();const prepared=reader.read(value);
 assert.equal(prepared.status,'ready');assert.deepEqual(prepared.sections[0].parts,transcriptContextParts(displayed));assert.deepEqual(prepared.sectionFor(displayed),prepared.sections[0]);assert.equal(prepared.sectionFor({...displayed}).status,'pending','same-label unretained wrapper cannot borrow a prepared part array');assert.deepEqual(prepared.counts,{models:1,displayedModels:1,parts:2,geometryParts:2});
 for(const part of prepared.sections[0].parts)assert.deepEqual(prepared.currentPart(part),currentTranscriptPart(models,part));reader.dispose();
});

test('identity-only composite membership gates stay stable across neutral snapshots and retire with exact view/local ownership',()=>{
 const clock=scheduler(),models=[model('A')],value=input(models),reader=createStagedTranscriptParts({scheduler:clock,workQuantum:1});reader.commit(value);clock.drain();const ready=reader.read(value),neutral=reader.read({...value});let localLive=true;const local={isCurrent:()=>localLive,subscribe:()=>()=>{}};
 assert.equal(ready.membership,neutral.membership);const gate=ready.membership.gateFor(models[0],local);assert.equal(gate,neutral.membership.gateFor(models[0],local));assert.equal(gate.isCurrent(),true);assert.equal(ready.membership.gateFor({...models[0]},local).isCurrent(),false);
 let retired=0;const release=gate.subscribe(()=>{retired++;});const moved={...value,min:1};reader.commit(moved);assert.equal(gate.isCurrent(),false);assert.equal(retired,1);reader.commit(value);clock.drain();assert.equal(gate.isCurrent(),false);const fresh=reader.read(value).membership.gateFor(models[0],local);assert.notEqual(fresh,gate);assert.equal(fresh.isCurrent(),true);localLive=false;assert.equal(fresh.isCurrent(),false);release();reader.dispose();
});

test('composite membership checks source and final local ownership after a reentrant predicate instead of caching a proof result',()=>{
 const clock=scheduler(),models=[model('A')],value=input(models),reader=createStagedTranscriptParts({scheduler:clock,workQuantum:1});reader.commit(value);clock.drain();let armed=false;
 const local={isCurrent(){if(armed)reader.commit({...value,sourceOwner:{}});return true;},subscribe:()=>()=>{}},gate=reader.read(value).membership.gateFor(models[0],local);assert.equal(gate.isCurrent(),true);armed=true;assert.equal(gate.isCurrent(),false);reader.dispose();
});

test('retiring membership observer cannot overwrite a newer reentrant committed view or leak a thrown observer error',()=>{
 const clock=scheduler(),models=[model('A')],value=input(models),reader=createStagedTranscriptParts({scheduler:clock,workQuantum:1});reader.commit(value);clock.drain();const membership=reader.read(value).membership,local={isCurrent:()=>true,subscribe:()=>()=>{}},gate=membership.gateFor(models[0],local),latest={...value,min:2};
 gate.subscribe(()=>reader.commit(latest));gate.subscribe(()=>{throw Error('observer');});assert.doesNotThrow(()=>reader.commit({...value,min:1}));clock.drain();assert.equal(reader.read(latest).status,'ready');assert.equal(reader.read({...value,min:1}).isCurrent(),false);reader.dispose();
});

test('Gene-only visible exon count preserves exact original raw exon projection separately from clipped CDS parts',()=>{
 for(const raw of [model('model-only',129),{...model('raw',129),details:{exonStarts:Array.from({length:129},(_,index)=>index*10),exonEnds:Array.from({length:129},(_,index)=>index*10+5)}},{...model('mapped'),details:{exonStarts:'0,10,',exonEnds:'5,15,'},mappedSegments:[{start:20,end:25,referenceStart:0,referenceEnd:5},{start:30,end:35,referenceStart:10,referenceEnd:15}]}]){
  const clock=scheduler(),models=[raw],value={...input(models),includeGeneExonCounts:true},reader=createStagedTranscriptParts({scheduler:clock,workQuantum:1});reader.commit(value);clock.drain();const expected=geneExons(raw).filter(exon=>exon.end>value.min&&exon.start<value.max).slice(0,128).length;assert.equal(reader.read(value).sections[0].visibleExons,expected);reader.dispose();
 }
});

test('raw membership rejects retirement caused by the final current predicate without an extra predicate call',()=>{
 const clock=scheduler(),models=[model('A')];let armed=false,calls=0,reentered=false,reader;
 const value={...input(models),isCurrent(){if(armed&&++calls===4){armed=false;reentered=true;reader.commit({...value,sourceOwner:{}});}return true;}};
 reader=createStagedTranscriptParts({scheduler:clock,workQuantum:1});reader.commit(value);clock.drain();const gate=reader.read(value).membership.gateFor(models[0],{isCurrent:()=>true,subscribe:()=>()=>{}});armed=true;calls=0;
 assert.equal(gate.isCurrent(),false);assert.equal(reentered,true);reader.dispose();
});

test('prepared geometry preserves raw original part payload while menus retain the distinct canonical wrapper',()=>{
 const clock=scheduler(),models=[model('A')],value=input(models),reader=createStagedTranscriptParts({scheduler:clock,workQuantum:1});reader.commit(value);clock.drain();const section=reader.read(value).sections[0];
 assert.deepEqual(section.geometryParts,originalTranscriptDisplay.transcriptDisplaySegments(models[0]).filter(part=>part.end>value.min&&part.start<value.max));assert.deepEqual(section.parts,transcriptContextParts(models[0]));
 assert.equal(Object.hasOwn(section.geometryParts[0],'track'),false);assert.equal(Object.hasOwn(section.parts[0],'track'),true);reader.dispose();
});
