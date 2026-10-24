import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
import {sceneScheduler} from './helpers/staged-scene-fixture.js';

const fixture=JSON.parse(await readFile(new URL('./fixtures/scene-projection-before-staging.json',import.meta.url),'utf8'));
const scientific=JSON.parse(await readFile(new URL('./fixtures/projection-before-cooperative.json',import.meta.url),'utf8'));
const blob=source=>createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex');
const url=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const rewrite=(source,base,overrides={})=>source.replace(/from\s*(['"])([^'"]+)\1/g,(_,quote,path)=>'from '+JSON.stringify(overrides[path]||new URL(path,base).href));
const oldSummary=url(rewrite(scientific.evidence.source,new URL('../shared/evidence-viewport.js',import.meta.url)));
const oldTrack=url(rewrite(scientific.track.source,new URL('../src/track-projection.js',import.meta.url),{'../shared/evidence-viewport.js':oldSummary}));
const oldTargets=url(rewrite(fixture.targets.source,new URL('../src/scene-targets.js',import.meta.url)));
const oldGuides=url(rewrite(fixture.guides.source,new URL('../shared/guide-presentation.js',import.meta.url)));
const original=await import(url(rewrite(fixture.cache.source,new URL('../src/evidence-projection-cache.js',import.meta.url),{'./track-projection.js':oldTrack,'./scene-targets.js':oldTargets,'../shared/guide-presentation.js':oldGuides})));
const create=async options=>(await import('../src/staged-scene-evidence.js')).createStagedSceneEvidenceReader(options);
const base=tracks=>({owner:{},isCurrent:()=>true,tracks,overlays:{},min:0,max:100,limit:17,selected:null,displayedGuides:[],excludeGenes:false,fullOverflow:false});
const expected=input=>original.selectViewportEvidence(original.projectViewportEvidence(input),input.selected,input.limit,{fullOverflow:input.fullOverflow});

test('frozen original scene reader fragments guides and scientific dependencies retain exact Git blobs',()=>{
 for(const value of [fixture.cache,fixture.targets,fixture.guides,scientific.track,scientific.evidence])assert.equal(blob(value.source),value.gitBlob);
});

test('staged scene output preserves full original mapped fragments guide exclusions selection and symbol gates',async()=>{
 const clock=sceneScheduler(),reader=await create({scheduler:clock,workQuantum:7}),gate={isCurrent:()=>true,subscribe:()=>()=>{}},duplicate={id:'same',name:'duplicate',start:4,end:9,value:0};
 const features=Array.from({length:151},(_,i)=>({id:'record'+i,name:'name'+i,start:i%90,end:i%90+2,value:[-4,4,0,null][i%4],details:{ordinal:i},[AUTOMATIC_PRESENTATION_GATE]:gate}));
 features.splice(5,0,duplicate,duplicate,{id:'mapped',name:'mapped',start:1000,end:1020,mappedSegments:[{start:20,end:23},{start:100,end:100}],value:-3});
 const tracks=[{id:'signal',kind:'conservation',features,[AUTOMATIC_PRESENTATION_GATE]:gate},{id:'intervals',kind:'custom',features},{id:'guides',kind:'custom',presentation:'guide-binding-sites',runId:'run-A',features:[{id:'shown',sourceRecordId:'g',start:1,end:3},{id:'other',sourceRecordId:'other',start:1,end:3}]},{id:'genes',kind:'genes',features:[{id:'g',start:1,end:5}]}];
 let first=true;try{for(const fullOverflow of [false,true])for(const selected of [null,features[130],{id:'unmatched',name:'duplicate',start:4}]){
  const input={...base(tracks),owner:tracks,fullOverflow,selected,displayedGuides:[{runId:'run-A',g:{id:'g'}}]};reader.commit(input);if(first)assert.equal(reader.read(input).status,'pending');first=false;await clock.drain();const value=reader.read(input);assert.equal(value.status,'ready');assert.deepEqual(value.tracks,expected(input));assert.equal(JSON.stringify(value.tracks),JSON.stringify(expected(input)));assert.equal(value.tracks[0][AUTOMATIC_PRESENTATION_GATE],gate);assert.deepEqual(value.tracks.find(track=>track.id==='guides').features.map(feature=>feature.id),['other']);
 }}finally{reader.dispose();assert.equal(clock.size,0);}
});

test('one independent source arrival retains exact ready track output while the new source stages',async()=>{
 const clock=sceneScheduler(),reader=await create({scheduler:clock,workQuantum:4}),a={id:'A',kind:'custom',features:[{id:'a',start:5,end:10}]},b={id:'B',kind:'conservation',features:Array.from({length:300},(_,i)=>({id:'b'+i,start:i/4,end:i/4+1,value:i}))},input=base([a]);
 try{reader.commit(input);await clock.drain();const first=reader.read(input).tracks[0],next={...input,tracks:[a,b]};reader.commit(next);const during=reader.read(next);assert.equal(during.layers[0].status,'ready');assert.equal(during.layers[1].status,'pending');assert.equal(during.tracks[0],first);assert.equal(during.tracks.length,1);await clock.drain();assert.equal(reader.read(next).tracks[0],first);assert.deepEqual(reader.read(next).tracks,expected(next));}
 finally{reader.dispose();assert.equal(clock.size,0);}
});

test('viewport and owner ABA never expose stale tracks or partial cancelled source output',async()=>{
 const clock=sceneScheduler(),reader=await create({scheduler:clock,workQuantum:4}),track={id:'source',kind:'custom',features:Array.from({length:300},(_,i)=>({start:i,end:i+2}))},input=base([track]);
 try{reader.commit(input);clock.step();const changed={...input,min:100,max:200};assert.equal(reader.read(changed).tracks.length,0);reader.commit(changed);const other={...input,owner:{}};reader.commit(other);reader.commit(input);assert.equal(reader.read(input).tracks.length,0);await clock.drain();assert.deepEqual(reader.read(input).tracks,expected(input));}
 finally{reader.dispose();assert.equal(clock.size,0);}
});
