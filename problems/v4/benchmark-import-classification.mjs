// Isolated candidate only: no runtime changes or browser performance verdict.
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {isImportedTrack,importedRecordIdentity,sourceScopedImportedTracks} from '../../shared/import-source-context.js';

const recordsOf=track=>Array.isArray(track?.features)?track.features:track?.features&&typeof track.features==='object'?[track.features]:[];
function candidate(tracks,scope){
 const entries=(tracks||[]).map(track=>({track,imported:isImportedTrack(track)}));
 const blocked=new Set(entries.filter(entry=>entry.imported).filter(({track})=>recordsOf(track).some(feature=>feature.details?.variantRecords&&!importedRecordIdentity(track,feature).resolved)).map(({track})=>track.importDataset?.id||track.id));
 return entries.map(({track,imported})=>{
  if(!imported)return track;
  if(track.vcfDataset&&!track.features?.length){const compatible=track.assembly===scope.genome&&track.vcfDataset.contigs.includes(scope.chrom);return {...track,features:[],status:compatible?'waiting':'unavailable',error:compatible?undefined:'Compact genotype source belongs to another assembly/contig; original source remains stored.',sourceRecordCount:track.vcfDataset.recordCount};}
  const all=recordsOf(track),features=all.flatMap(feature=>{const identity=importedRecordIdentity(track,feature);if(blocked.has(track.importDataset?.id||track.id)||!identity.resolved||identity.assembly!==scope.genome||identity.contig!==scope.chrom)return [];const {mappedSegments,referenceStart,referenceEnd,mappingStatus,...original}=feature;return [{...original,start:identity.start,end:identity.end}];});
  return {...track,features,status:features.length?track.status:'unavailable',error:features.length?track.error:'Imported source is unresolved or belongs to another assembly/contig. Original records remain stored.',sourceRecordCount:all.length};
 });
}
const scope={genome:'hg38',chrom:'chr11'};
const evidence=[{id:'genes',features:Array.from({length:400},(_,i)=>({start:i*240,end:i*240+200,name:`gene-${i}`}))},{id:'signal',features:Array.from({length:2000},(_,i)=>({start:i*50,end:i*50+40,value:i%19}))}];
const imported={id:'import',source:'User import',assembly:'hg38',features:[{start:1,end:2,anchor:{assembly:'hg38',contig:'chr11',start0:1,end0:2}}]};
const cases=[evidence,[...evidence,imported],[{...imported,source:undefined,features:imported.features.map(feature=>({...feature,provenance:{source:'User import'}}))}], [{id:'compact',importDataset:{id:'source'},assembly:'hg38',features:[],vcfDataset:{contigs:['chr11'],recordCount:23770}}]];
for(const tracks of cases)assert.deepEqual(candidate(tracks,scope),sourceScopedImportedTracks(tracks,scope));
function measure(fn,tracks,count){const start=performance.now();for(let i=0;i<count;i++)fn(tracks,scope);return performance.now()-start;}
const runs=[];
for(let run=0;run<5;run++)for(const [fixture,tracks] of cases.entries()){
 // Alternate order; retain the first measured iteration and its cost.
 const order=run%2? [['candidate',candidate],['original',sourceScopedImportedTracks]]:[['original',sourceScopedImportedTracks],['candidate',candidate]];
 const result={run,fixture};for(const [name,fn] of order){result[`${name}FirstMs`]=measure(fn,tracks,1);result[`${name}1000Ms`]=measure(fn,tracks,1000);}runs.push(result);
}
console.log(JSON.stringify({scope:'Node source-level classification candidate only; not native browser acknowledgment, physical presentation, or full App cost. Four literal fixtures deep-equal; no production change.',runs},null,2));
