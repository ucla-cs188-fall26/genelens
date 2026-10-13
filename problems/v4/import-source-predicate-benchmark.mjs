import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {isImportedTrack} from '../../shared/import-source-context.js';

const recordsOf=track=>Array.isArray(track?.features)?track.features:track?.features&&typeof track.features==='object'?[track.features]:[];
const original=track=>!!track?.importDataset||/^User (?:VCF )?import$/.test(track?.source||'')||recordsOf(track).some(feature=>/^User (?:VCF )?import$/.test(feature?.provenance?.source||''));
const records=Array.from({length:2400},()=>({provenance:{source:'UCSC'}}));
const variants=[{name:'no imported rows',track:{source:'UCSC',features:records}},{name:'missing provenance fields',track:{features:Array.from({length:2400},()=>({}))}},{name:'last imported row',track:{source:'UCSC',features:[...records.slice(0,-1),{provenance:{source:'User import'}}]}},{name:'first imported row',track:{source:'UCSC',features:[{provenance:{source:'User VCF import'}},...records.slice(1)]}}];
const calls=1000,trials=6,result=[];
for(const {name,track}of variants){
 assert.equal(isImportedTrack(track),original(track));
 for(let warm=0;warm<200;warm++){original(track);isImportedTrack(track);}
 const samples=[];
 for(let trial=0;trial<trials;trial++){
  const sample={trial};
  for(const [label,fn]of trial%2?[['candidate',isImportedTrack],['original',original]]:[['original',original],['candidate',isImportedTrack]]){
   let trueCount=0;const start=performance.now();for(let call=0;call<calls;call++)trueCount+=Number(fn(track));sample[label]={milliseconds:performance.now()-start,trueCount};
  }
  assert.equal(sample.candidate.trueCount,sample.original.trueCount);samples.push(sample);
 }
 result.push({name,records:records.length,samples});
}
console.log(JSON.stringify({scope:'Node predicate microbenchmark only; not browser interaction latency or AC42 acceptance. Complete row scans and classification oracle retained.',node:process.version,callsPerTrial:calls,trials,result},null,2));
