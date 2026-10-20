import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createEvidenceSelectionReader,projectViewportEvidence,selectViewportEvidence,sameEvidenceRecord} from '../../src/evidence-projection-cache.js';

// Exact pre-candidate reader behavior from ba03f0e. The original semantic
// projection/selection functions are shared, not approximated in this harness.
const identicalItems=(a,b)=>a.length===b.length&&a.every((value,index)=>Object.is(value,b[index]));
function identicalSelectedTrack(a,b){
 const keys=Object.keys(a);
 return keys.length===Object.keys(b).length&&keys.every(key=>Object.prototype.hasOwnProperty.call(b,key)&&
  (key==='features'||key==='overflow'?identicalItems(a[key],b[key]):Object.is(a[key],b[key])));
}
function baselineReader(select=selectViewportEvidence){
 let previous=new Map(),previousLimit,previousOverflow,previousResult;
 return (projection,selected,limit,{fullOverflow=false}={})=>{
  const result=select(projection,selected,limit,{fullOverflow}),next=new Map();
  for(let index=0;index<result.length;index++){
   const old=limit===previousLimit&&fullOverflow===previousOverflow?previous.get(projection[index]):null;
   if(old&&identicalSelectedTrack(result[index],old))result[index]=old;
   next.set(projection[index],result[index]);
  }
  previous=next;previousLimit=limit;previousOverflow=fullOverflow;
  if(previousResult&&identicalItems(result,previousResult))return previousResult;
  previousResult=result;return result;
 };
}

function workload(span,operations){
 const tracks=[
  {id:'synthetic-genes',kind:'genes',features:Array.from({length:400},(_,i)=>({start:i*240,end:i*240+200,name:'gene-'+i}))},
  {id:'synthetic-signal',kind:'acetylation',type:'wig',features:Array.from({length:2000},(_,i)=>({start:i*50,end:i*50+40,value:i%19}))},
 ],limit=32,projection=projectViewportEvidence({tracks,overlays:{},min:0,max:span,limit});
 const picks=projection.map(item=>item.visible.at(-1)).filter(Boolean);
 const selections=Array.from({length:operations},(_,i)=>i%25===23?picks[Math.floor(i/25)%picks.length]:i%25===24?null:{kind:'Selection',name:'Selected sequence',start:i%180,end:i%180+1});
 let injectionTransitions=0;
 for(const selected of selections)for(const item of projection){const exact=item.visible.find(record=>sameEvidenceRecord(record,selected));if(exact&&!item.projected.some(record=>sameEvidenceRecord(record,exact)))injectionTransitions++;}
 return {projection,selections,limit,metadata:{source:'Generated representative AUT42 track formulas, not biological observations',inputTracks:tracks.map(track=>({id:track.id,kind:track.kind,type:track.type??null,records:track.features.length})),viewport:{min:0,max:span},limit,fullOverflow:false,visibleRecords:projection.map(item=>item.visible.length),projectedRecords:projection.map(item=>item.projected.length),operations,selections:{nativeUnmatched:selections.filter(item=>item?.kind==='Selection').length,matching:selections.filter(item=>item&&item.kind!=='Selection').length,deselection:selections.filter(item=>item===null).length,injectionTransitions},projectionPolicy:'Actual projectViewportEvidence; immutable projection references reused throughout each independent reader repetition'}};
}
function parityCheck(input){
 const baseline=baselineReader(),candidate=createEvidenceSelectionReader();
 for(const selected of input.selections){
  const expected=baseline(input.projection,selected,input.limit),actual=candidate(input.projection,selected,input.limit);
  assert.deepStrictEqual(actual,expected);
  for(let track=0;track<expected.length;track++)for(const field of ['features','overflow'])for(let index=0;index<expected[track][field].length;index++)assert.equal(actual[track][field][index],expected[track][field][index]);
 }
 return {status:'pass',operations:input.selections.length,checks:'Full output deep equality plus exact feature/overflow record references and ordering, before any timed repetitions'};
}
function sample(factory,input){
 let selectionCalls=0,selectedTrackReconstructions=0,outputChanges=0,previous;
 const reader=factory((...args)=>{selectionCalls++;selectedTrackReconstructions+=args[0].length;return selectViewportEvidence(...args);});
 const coldCpuStart=process.cpuUsage(),coldStart=performance.now();
 previous=reader(input.projection,input.selections[0],input.limit);
 const coldWallMs=performance.now()-coldStart,coldCpu=process.cpuUsage(coldCpuStart),coldCalls=selectionCalls,coldReconstructions=selectedTrackReconstructions;
 const cpuStart=process.cpuUsage(),start=performance.now();
 for(const selected of input.selections){const output=reader(input.projection,selected,input.limit);if(output!==previous)outputChanges++;previous=output;}
 const wallMs=performance.now()-start,cpu=process.cpuUsage(cpuStart);
 return {coldConstruction:{operations:1,wallMs:coldWallMs,cpuUserMs:coldCpu.user/1000,cpuSystemMs:coldCpu.system/1000,selectionCalls:coldCalls,selectedTrackReconstructions:coldReconstructions},warmRepeatedReads:{operations:input.selections.length,wallMs,cpuUserMs:cpu.user/1000,cpuSystemMs:cpu.system/1000,selectionCalls:selectionCalls-coldCalls,selectedTrackReconstructions:selectedTrackReconstructions-coldReconstructions,outputChanges}};
}
function sourceIdentity(){
 const harness=readFileSync(new URL(import.meta.url)),current=readFileSync(new URL('../../src/evidence-projection-cache.js',import.meta.url));
 const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
 const section=(start,end)=>{const a=harness.indexOf(start),b=harness.indexOf(end,a+start.length);if(a<0||b<a)throw new Error('Harness source identity delimiters unavailable.');return harness.subarray(a,b);};
 return {algorithm:'SHA-256, raw file/section bytes (including checked-out line endings)',harness:{bytes:harness.length,sha256:sha(harness)},currentEvidenceProjectionCache:{bytes:current.length,sha256:sha(current)},declaredBaselineImplementation:{base:'ba03f0e',sha256:sha(section('const identicalItems=','function workload(')),meaning:'Copied local baseline behavior plus original all-field comparison; hash binds this declaration, not an independently retrieved git object'},workload:{sha256:sha(section('function workload(','function parityCheck('))}};
}
const median=values=>{const ordered=[...values].sort((a,b)=>a-b),mid=Math.floor(ordered.length/2);return ordered.length%2?ordered[mid]:(ordered[mid-1]+ordered[mid])/2;};
export function runSelectionMatchingMicrobenchmark({operations=2500,repetitions=7,warmupRepetitions=2}={}){
 for(const [name,value,min,max]of [['operations',operations,100,10000],['repetitions',repetitions,3,15],['warmupRepetitions',warmupRepetitions,1,5]])if(!Number.isSafeInteger(value)||value<min||value>max)throw new Error(`${name} must be an integer in [${min},${max}].`);
 const workloads=[workload(200,operations),workload(100000,operations)];
 // Verify BOTH workloads before timing either; no silently skipped parity.
 const parity=workloads.map(parityCheck);
 const results=workloads.map((input,index)=>{
  const warmup=[],measured=[];
  for(let round=0;round<warmupRepetitions+repetitions;round++){
   const order=round%2?['candidate','baseline']:['baseline','candidate'],row={round,order};
   for(const name of order)row[name]=sample(name==='baseline'?baselineReader:createEvidenceSelectionReader,input);
   (round<warmupRepetitions?warmup:measured).push(row);
  }
  return {metadata:input.metadata,parity:parity[index],warmup,measured,summary:Object.fromEntries(['baseline','candidate'].map(name=>[name,{coldConstructionWallMedianMs:median(measured.map(row=>row[name].coldConstruction.wallMs)),warmReadWallMedianMs:median(measured.map(row=>row[name].warmRepeatedReads.wallMs)),warmReadCpuUserMedianMs:median(measured.map(row=>row[name].warmRepeatedReads.cpuUserMs)),warmReadCpuSystemMedianMs:median(measured.map(row=>row[name].warmRepeatedReads.cpuSystemMs))}]))};
 });
 return {schema:'biolens-selection-matching-microbenchmark/1',baseline:'ba03f0e createEvidenceSelectionReader copied verbatim in behavior; same all-field identity recovery',sourceIdentity:sourceIdentity(),environment:{node:process.version,platform:process.platform,arch:process.arch},configuration:{operations,repetitions,warmupRepetitions,independentReadersPerSample:true,cold:'One first call per fresh reader timed separately; warm reads then process the complete declared operation list',order:'Alternating baseline/candidate first; warmup reported separately, never merged into measured summaries'},results,scope:{timing:'Node synchronous matching/allocation CPU and elapsed time only; no React rendering, worker transfer, DOM, GPU or RAF measurement',memory:'Not measured; no heap/GC/retained-index cardinality claims',acceptance:'Not browser improvement or AUT42 acceptance; unchanged native/browser protocol remains required',data:'Generated metadata only; no network, subprocess, dataset access or scientific result claims'}};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{console.log(JSON.stringify(runSelectionMatchingMicrobenchmark(),null,2));}
 catch(error){console.error('Selection microbenchmark refused/failed: '+String(error?.message||error).slice(0,500));process.exitCode=1;}
}
