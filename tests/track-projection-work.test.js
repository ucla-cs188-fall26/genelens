import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as current from '../src/track-projection.js';
import * as evidence from '../shared/evidence-viewport.js';

const fixture=JSON.parse(await readFile(new URL('./fixtures/projection-before-cooperative.json',import.meta.url),'utf8'));
const blob=source=>createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex');
const dataURL=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const rewrite=(source,base,overrides={})=>source.replace(/from\s*(['"])([^'"]+)\1/g,(_,quote,path)=>'from '+JSON.stringify(overrides[path]||new URL(path,base).href));
const oldEvidenceURL=dataURL(rewrite(fixture.evidence.source,new URL('../shared/evidence-viewport.js',import.meta.url)));
const original=await import(dataURL(rewrite(fixture.track.source,new URL('../src/track-projection.js',import.meta.url),{'../shared/evidence-viewport.js':oldEvidenceURL})));
const originalEvidence=await import(oldEvidenceURL);
const drain=work=>{const yields=[];let step;do{step=work.next();if(!step.done)yields.push(step.value);}while(!step.done);return {value:step.value,yields};};
const outcome=operation=>{try{return {value:operation()};}catch(error){return {error:{name:error.name,message:error.message}};}};
const dense=()=>Array.from({length:513},(_,index)=>({id:'duplicate-'+(index%3),start:(index%100)*3,end:(index%100)*3+2.5,value:[-7,7,0,-0,null,undefined,NaN,Infinity][index%8],name:'record-'+index,details:{sourceOrdinal:index,sourceVersion:'literal-release'}}));

test('frozen original whole sources retain exact reviewed Git blob identities',()=>{
 assert.equal(blob(fixture.track.source),fixture.track.gitBlob);assert.equal(blob(fixture.evidence.source),fixture.evidence.gitBlob);
});
test('cooperative projection APIs preserve complete frozen outputs and exact original record references',()=>{
 for(const name of ['projectSignalWork','projectIntervalsWork','signalMaximumWork'])assert.equal(typeof current[name],'function',name);
 assert.equal(typeof evidence.summarizeEvidenceWork,'function');
 const records=dense();records.push({id:'terminal',start:300,end:300,value:null},{id:'internal',start:150,end:150,value:0});
 const gate=Symbol('original presentation gate'),gateValue=Object.freeze({testOwner:true});records[0][gate]=gateValue;const unchanged=JSON.stringify(records);
 for(const bins of [1,17,140,1000]){
  for(const name of ['projectSignal','projectIntervals']){
   const expected=original[name](records,0,300,bins,{sourceEnd:300});
   const work=name==='projectSignal'?current.projectSignalWork(records,0,300,bins,{workQuantum:7}):current.projectIntervalsWork(records,0,300,bins,{sourceEnd:300},{workQuantum:7});
   const result=drain(work).value;assert.deepEqual(result,expected);assert.equal(JSON.stringify(result),JSON.stringify(expected));
   if(records.length<=bins)assert.equal(result,records,'Fast path returns original array');
   else for(let index=0;index<result.length;index++){
    const actualMembers=result[index].details.aggregation.originalFeatures,expectedMembers=expected[index].details.aggregation.originalFeatures;
    assert.equal(actualMembers.length,expectedMembers.length);for(let row=0;row<actualMembers.length;row++)assert.equal(actualMembers[row],expectedMembers[row],'Occurrence/index identity, not duplicate ID matching');
   }
  }
 }
 for(const track of [undefined,{scaleLock:[-2,4]}])assert.equal(drain(current.signalMaximumWork(records,track,{workQuantum:3})).value,original.signalMaximum(records,track));
 assert.deepEqual(drain(evidence.summarizeEvidenceWork(records,0,300,'signal',17,{sourceEnd:300},{workQuantum:3})).value,originalEvidence.summarizeEvidence(records,0,300,'signal',17,{sourceEnd:300}));
 assert.equal(JSON.stringify(records),unchanged);assert.equal(records[0][gate],gateValue);
});
test('cooperative yields occur inside grouping aggregation and original-member work, then cancellation refuses result',()=>{
 const records=dense();
 for(const [factory,phases] of [
  [options=>current.projectSignalWork(records,0,300,17,options),['projection-signal-group','projection-signal-members']],
  [options=>current.projectIntervalsWork(records,0,300,17,{sourceEnd:300},options),['projection-interval-aggregate','projection-interval-members']]]){
  let live=true;const result=drain(factory({workQuantum:1,isCurrent:()=>live}));for(const phase of phases)assert.ok(result.yields.some(item=>item.phase===phase),phase);
  const work=factory({workQuantum:1,isCurrent:()=>live});assert.equal(work.next().done,false);live=false;assert.throws(()=>work.next(),error=>error.name==='AbortError');
  for(const phase of phases){
   live=true;const internal=factory({workQuantum:1,isCurrent:()=>live});let observed;
   do{observed=internal.next();assert.equal(observed.done,false);}while(observed.value.phase!==phase||observed.value.work<25);
   live=false;assert.throws(()=>internal.next(),error=>error.name==='AbortError','Cancellation inside '+phase);
  }
  live=true;const retired=factory({workQuantum:1,isCurrent:()=>live});assert.equal(retired.next().done,false);assert.deepEqual(retired.return(),{value:undefined,done:true});
 }
});
test('unusual original bins and malformed inputs retain frozen behavior rather than new interpretation',()=>{
 for(const name of ['projectSignal','projectIntervals'])for(const bins of [0,-1,1.5])for(const records of [[],[{start:0,end:1,value:0},{start:1,end:2,value:null}],new Array(3),null]){
  const expected=outcome(()=>original[name](records,0,3,bins,{sourceEnd:3}));
  const actual=outcome(()=>drain(name==='projectSignal'?current.projectSignalWork(records,0,3,bins,{workQuantum:1}):current.projectIntervalsWork(records,0,3,bins,{sourceEnd:3},{workQuantum:1})).value);
  assert.deepEqual(actual,expected);
 }
});
test('private quantum validates before fast paths and cancellation checks both sides of fast returns',()=>{
 const factories=[options=>current.projectSignalWork([],0,1,140,options),options=>current.projectIntervalsWork([],0,1,140,{},options),options=>current.signalMaximumWork([],{scaleLock:[-2,4]},options),options=>evidence.summarizeEvidenceWork([],0,1,'interval',0,{},options)];
 for(const factory of factories){
  for(const workQuantum of [0,-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,'2'])assert.throws(()=>factory({workQuantum}).next(),/quantum/);
  let live=false;assert.throws(()=>factory({isCurrent:()=>live}).next(),error=>error.name==='AbortError');live=true;
  const work=factory({isCurrent:()=>live});assert.equal(work.next().done,false);live=false;assert.throws(()=>work.next(),error=>error.name==='AbortError');
 }
});
test('legacy custom array filter and reducer behavior remain atomic without extra getter calls',()=>{
 for(const name of ['projectIntervals','signalMaximum']){
  const make=()=>{const records=[{start:0,end:1,value:-3},{start:1,end:2,value:4}];let calls=0;Object.defineProperty(records,name==='projectIntervals'?'filter':'reduce',{get(){calls++;return Array.prototype[name==='projectIntervals'?'filter':'reduce'];}});return {records,calls:()=>calls};};
  const before=make(),after=make();const expected=name==='projectIntervals'?original.projectIntervals(before.records,0,2,1):original.signalMaximum(before.records);
  const actual=drain(name==='projectIntervals'?current.projectIntervalsWork(after.records,0,2,1,{},{}):current.signalMaximumWork(after.records,undefined,{})).value;
  assert.deepEqual(actual,expected);assert.equal(after.calls(),before.calls());
 }
});
