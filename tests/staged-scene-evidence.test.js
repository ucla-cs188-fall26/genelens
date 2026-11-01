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

test('selected aliases missing metadata duplicate tracks and hidden genes remain exact without hover recomputation',async()=>{
 const clock=sceneScheduler(),reader=await create({scheduler:clock,workQuantum:3}),idless={name:'Alias',start:4,end:9},a={id:'duplicate',kind:'custom',features:[idless,{id:'truthy',name:'Alias',start:4,end:9},{id:'nan',name:NaN,start:NaN,end:NaN}]},b={id:'duplicate',kind:'conservation',features:[{id:'other',start:3,end:5,value:-9}]},gene={id:'genes',kind:'genes',features:[{id:'g',start:1,end:5}]},input=base([a,a,b,gene]);
 try{for(const selected of [null,{id:'unmatched',name:'Alias',start:4},{name:'Alias',start:4},{id:'nan',name:NaN,start:NaN}]){
  const current={...input,selected,excludeGenes:true,fullOverflow:true};reader.commit(current);await clock.drain();assert.deepEqual(reader.read(current).tracks,expected(current));assert.equal(reader.read(current).tracks.length,3);
 }
 const current={...input,selected:null};reader.commit(current);await clock.drain();const output=reader.read(current),hover={...current};reader.commit(hover);assert.equal(clock.size,0);assert.equal(reader.read(hover),output);assert.equal(reader.read(hover).tracks[0],reader.read(hover).tracks[1]);
 }finally{reader.dispose();assert.equal(clock.size,0);}
});

test('guide run and source-specific failure do not hide an independent ready track or invent partial results',async()=>{
 const clock=sceneScheduler(),reader=await create({scheduler:clock,workQuantum:2}),good={id:'good',kind:'custom',features:[{id:'safe',start:2,end:3}]},bad={id:'bad',kind:'conservation',features:[null]},guides={id:'guide',kind:'custom',runId:'run-A',presentation:'guide-binding-sites',features:[{id:'retain',sourceRecordId:'g',start:1,end:3}]},input={...base([good,bad,guides]),displayedGuides:[{runId:'other-run',g:{id:'g'}}]};
 try{reader.commit(input);await clock.drain();const value=reader.read(input);assert.equal(value.status,'failed');assert.equal(value.layers[1].status,'failed');assert.equal(value.tracks.length,2);assert.deepEqual(value.tracks.map(track=>track.id),['good','guide']);assert.equal(value.tracks[1].features[0],guides.features[0]);reader.commit(input);assert.equal(clock.size,0,'Identical failed source must not auto-retry');}
 finally{reader.dispose();}
});

test('actual staged internals yield and abort inside maxima guide fragment aggregation and selection-index/member phases',async()=>{
 const {sceneProjectionWork,sceneSelectionWork,selectionSignature}=await import('../src/scene-evidence-work.js');
 const records=Array.from({length:80},(_,i)=>({id:'r'+i,start:i,end:i+3,value:i,mappedSegments:[{start:i,end:i+1},{start:i+1,end:i+2}]})),track={id:'guide',kind:'conservation',runId:'run',presentation:'guide-binding-sites',features:records},input={...base([track]),displayedGuides:Array.from({length:8},(_,i)=>({runId:'other',g:{id:i}}))};
 const phases=['projection-signal-maximum','scene-guide-index','scene-guide-filter','scene-visible-record','scene-visible-fragment','projection-signal-group','projection-signal-members','scene-selection-index'];
 for(const phase of phases){let live=true,work=sceneProjectionWork(track,input,{workQuantum:1,isCurrent:()=>live}),step;do{step=work.next();assert.equal(step.done,false,phase+' must be reached');}while(step.value.phase!==phase);live=false;assert.throws(()=>work.next(),{name:'AbortError'});}
 let complete=sceneProjectionWork(track,input,{workQuantum:3,isCurrent:()=>true}),step;do{step=complete.next();}while(!step.done);const projection=step.value;let live=true,selection=sceneSelectionWork(projection,selectionSignature(projection,records[70]),17,true,{workQuantum:1,isCurrent:()=>live});do{step=selection.next();assert.equal(step.done,false);}while(step.value.phase!=='scene-selection-members');live=false;assert.throws(()=>selection.next(),{name:'AbortError'});
});

test('late cancelled scheduler callback cannot consume replacement work and observer failures or reentrant disposal do not leak',async()=>{
 const callbacks=[],scheduled=new Map();let serial=0,notifications=0;const scheduler={schedule:fn=>{callbacks.push(fn);scheduled.set(++serial,fn);return serial;},cancel:id=>scheduled.delete(id)},reader=await create({scheduler,workQuantum:1,onChange:()=>{notifications++;if(notifications%2)throw Error('observer');return Promise.reject(Error('async observer'));}}),track={id:'A',kind:'custom',features:[{start:1,end:2}]},input=base([track]);
 reader.commit(input);const old=callbacks[0];reader.commit({...input,owner:{}});const before=[...scheduled.keys()];old();assert.deepEqual([...scheduled.keys()],before,'Retired callback must not take new owner timer slot');
 while(scheduled.size){const [id,callback]=scheduled.entries().next().value;scheduled.delete(id);callback();}await Promise.resolve();assert.ok(notifications>0);reader.dispose();assert.equal(scheduled.size,0);
 const clock=sceneScheduler();let currentReader;currentReader=await create({scheduler:clock,onChange:()=>currentReader.dispose()});currentReader.commit(input);await clock.drain();assert.equal(clock.size,0);assert.equal(currentReader.read(input).tracks.length,0);
});

test('Molecule legacy same-ID maximum dependency includes the actual last hidden source without coupling unrelated IDs',async()=>{
 const clock=sceneScheduler(),reader=await create({scheduler:clock}),a={id:'same',kind:'conservation',features:[{id:'a',start:1,end:3,value:2}]},last={id:'same',kind:'custom',features:[{id:'last',start:1,end:3,value:-19}]},other={id:'other',kind:'genes',features:[]},input={...base([a,last,other]),overlays:{custom:false},maximaById:true};
 try{reader.commit(input);await clock.drain();const maxima=new Map(input.tracks.map(track=>[track.id,track.id==='same'?19:1]));assert.deepEqual(reader.read(input).tracks,expected({...input,maxima}));assert.equal(reader.read(input).tracks[0].maximum,19);}
 finally{reader.dispose();}
});

test('invalid work quantum refuses without scheduling or source mutation',async()=>{
 for(const workQuantum of [0,-1,.5,NaN,Infinity])await assert.rejects(create({scheduler:sceneScheduler(),workQuantum}),/positive safe integer/);
});

test('fair per-source quanta publish a small independent source before a large source completes',async()=>{
 const clock=sceneScheduler(),reader=await create({scheduler:clock,workQuantum:2}),large={id:'large',kind:'conservation',features:Array.from({length:600},(_,i)=>({id:'l'+i,start:i/10,end:i/10+1,value:i}))},small={id:'small',kind:'custom',features:[{id:'s',start:2,end:3}]},input=base([large,small]);
 try{reader.commit(input);let turns=0;while(reader.read(input).layers[1].status!=='ready'){assert.equal(clock.size,1);assert.ok(++turns<100);clock.step();}assert.equal(reader.read(input).layers[0].status,'pending');assert.deepEqual(reader.read(input).tracks.map(track=>track.id),['small']);await clock.drain();assert.deepEqual(reader.read(input).tracks,expected(input));}
 finally{reader.dispose();}
});

test('original malformed fragment and source errors retain exact name/message without output adoption',async()=>{
 const {sceneProjectionWork}=await import('../src/scene-evidence-work.js'),outcome=run=>{try{return {value:run()};}catch(error){return {name:error.name,message:error.message};}},drain=work=>{let next;do{next=work.next();}while(!next.done);return next.value;};
 for(const features of [undefined,null,[null],[{start:1,end:3,mappedSegments:[null]}]]){
  const track={id:'bad',kind:'custom',features},input=base([track]),before=outcome(()=>original.projectViewportEvidence(input)),after=outcome(()=>drain(sceneProjectionWork(track,input,{workQuantum:1,isCurrent:()=>true})));assert.equal(after.name,before.name);assert.equal(after.message,before.message);
 }
});

test('scientific source revocation inside pending work retires its partial task rather than caching ready stale output',async()=>{
 const clock=sceneScheduler(),listeners=new Set();let active=true;const gate={isCurrent:()=>active,subscribe:listener=>{listeners.add(listener);return()=>listeners.delete(listener);}},track={id:'owned',kind:'conservation',features:Array.from({length:1000},(_,i)=>({start:i/20,end:i/20+1,value:i})),[AUTOMATIC_PRESENTATION_GATE]:gate},input=base([track]),reader=await create({scheduler:clock,workQuantum:1});
 try{reader.commit(input);clock.step();active=false;for(const listener of [...listeners])listener();await clock.drain();const value=reader.read(input);assert.equal(value.tracks.length,0);assert.equal(value.layers[0].status,'unavailable');assert.match(value.layers[0].reason,/source.*retired/i);assert.equal(clock.size,0);assert.equal(listeners.size,0);}
 finally{reader.dispose();assert.equal(listeners.size,0);}
});

test('immutable raw signal reuse still rebuilds for changed maximum cap scale source and owner',async()=>{const clock=sceneScheduler(),reader=await create({scheduler:clock}),features=Object.freeze([Object.freeze({id:'a',start:5,end:10,value:2}),Object.freeze({id:'b',start:12,end:16,value:-3})]),gate={isCurrent:()=>true,subscribe:()=>()=>{}},track=Object.freeze({id:'signal',kind:'conservation',features,[AUTOMATIC_PRESENTATION_GATE]:gate}),input=base([track]);
 try{reader.commit(input);await clock.drain();const first=reader.read(input).tracks[0],pan={...input,min:1,max:99};reader.commit(pan);assert.equal(reader.read(pan).tracks[0],first,'all exact raw rows reuse their current mathematical output');const arrived={...pan,tracks:[track,{id:'unrelated',kind:'acetylation',features:Array.from({length:300},(_,i)=>({start:i/4,end:i/4+1,value:i%13}))}]};reader.commit(arrived);assert.equal(reader.read(arrived).tracks[0],first,'unrelated incoming source cannot hide ready exact signal');await clock.drain();for(const changed of [{...pan,maxima:new Map([['signal',8]])},{...pan,limit:1},{...pan,tracks:[Object.freeze({...track,scaleLock:Object.freeze([-8,8])})]},{...pan,tracks:[Object.freeze({...track,features:Object.freeze([...features])})]},{...pan,owner:{}}]){reader.commit(pan);await clock.drain();reader.commit(changed);assert.equal(reader.read(changed).status,'pending');await clock.drain();assert.deepEqual(reader.read(changed).tracks,expected(changed));}}finally{reader.dispose();}});
