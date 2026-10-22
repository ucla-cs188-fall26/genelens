// Actual production module and frozen pre-change loop oracle. Author UNRUN.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {projectReferenceInterval} from '../shared/coordinate-model.js';
import {isImportedTrack,importedRecordIdentity,sourceScopedImportedTracks,projectImportedTracks} from '../shared/import-source-context.js';

const recordsOf=track=>Array.isArray(track?.features)?track.features:track?.features&&typeof track.features==='object'?[track.features]:[];
// Exact original scoping/projection algorithms from base 2adfe62. Shared
// biological eligibility/mapping helpers are unchanged by this candidate.
function originalScoped(tracks,scope){
 const blockedDatasets=new Set((tracks||[]).filter(isImportedTrack).filter(track=>recordsOf(track).some(f=>f.details?.variantRecords&&!importedRecordIdentity(track,f).resolved)).map(track=>track.importDataset?.id||track.id));
 return (tracks||[]).map(track=>{
  if(!isImportedTrack(track))return track;
  if(track.vcfDataset&&!track.features?.length){const compatible=track.assembly===scope.genome&&track.vcfDataset.contigs.includes(scope.chrom);return {...track,features:[],status:compatible?'waiting':'unavailable',error:compatible?undefined:'Compact genotype source belongs to another assembly/contig; original source remains stored.',sourceRecordCount:track.vcfDataset.recordCount};}
  const all=recordsOf(track);
  const features=all.flatMap(feature=>{const id=importedRecordIdentity(track,feature);if(blockedDatasets.has(track.importDataset?.id||track.id)||!id.resolved||id.assembly!==scope.genome||id.contig!==scope.chrom)return [];
   const {mappedSegments,referenceStart,referenceEnd,mappingStatus,...original}=feature;
   return [{...original,start:id.start,end:id.end}];});
  return {...track,features,status:features.length?track.status:'unavailable',error:features.length?track.error:'Imported source is unresolved or belongs to another assembly/contig. Original records remain stored.',sourceRecordCount:all.length};
 });
}
function originalProjected(tracks,state){
 return originalScoped(tracks,state).map(track=>{
  if(!isImportedTrack(track)||state.browsingReference||!track.features.length)return track;
  const segments=state.sequenceRevision?.segments,reference=state.sequenceRevision?.reference;
  const validMap=reference?.assembly===state.genome&&reference?.contig===state.chrom&&Array.isArray(segments)&&segments.every(s=>s&&Number.isSafeInteger(s.length)&&s.length>0&&(!s.orientation||s.orientation==='+')&&(s.referenceStart===null||Number.isSafeInteger(s.referenceStart)&&s.referenceStart>=0))&&segments.reduce((n,s)=>n+s.length,0)===state.sequence?.length;
  if(!validMap)return !state.sequenceRevision&&state.sequence===state.reference?track:{...track,features:[],status:'unavailable',error:'Working coordinate map unavailable; original imported records retained.'};
  return {...track,features:track.features.flatMap((feature,recordIndex)=>{
   const pieces=projectReferenceInterval(state.sequenceRevision,feature.start,feature.end).map(p=>({...p,start:p.start+state.start,end:p.end+state.start}));
   const sourceRecordId=feature.id||`${track.id}:source-record:${recordIndex}`;
   return pieces.map((piece,index)=>({...feature,id:pieces.length>1?`${sourceRecordId}:display:${index}`:sourceRecordId,sourceRecordId,referenceStart:feature.start,referenceEnd:feature.end,mappedSegments:[piece],start:piece.start,end:piece.end,mappingStatus:'source-evidence-mapped-to-draft'}));
  })};
 });
}
const moduleFile=new URL('../shared/import-source-context.js',import.meta.url);
let instrumented=await readFile(moduleFile,'utf8');
const marker='export function isImportedTrack(track){';assert.equal(instrumented.split(marker).length,2);
instrumented=instrumented.replace(marker,'export let classificationCalls=0;export function resetClassificationCalls(){classificationCalls=0;}\n'+marker+'classificationCalls++;');
// The instrumented data URL has no relative module base. Resolve every real
// sibling dependency without replacing its implementation or parity oracle.
instrumented=instrumented.replace(/from\s+(['"])(\.\.?\/[^'"]+)\1/g,
 (_,quote,specifier)=>'from '+JSON.stringify(new URL(specifier,moduleFile).href));
const counted=await import('data:text/javascript;base64,'+Buffer.from(instrumented).toString('base64'));
const feature=(id,start=2,end=6,{assembly='hg38',chrom='chr1',imported=true}={})=>({id,name:id,start,end,anchor:{assembly,contig:chrom,start0:start,end0:end},...(imported?{provenance:{source:'User import'}}:{})});
function state(){return applyAction(initialState(),{id:'load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:0,sequence:'ACGTACGTACGT',source:'SIMULATED'}});}
function freeze(value){if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;}
function parity(tracks,scope){assert.deepEqual(sourceScopedImportedTracks(tracks,scope),originalScoped(tracks,scope));assert.deepEqual(projectImportedTracks(tracks,scope),originalProjected(tracks,scope));}

test('ordinary fixture projects with one classification and one provenance visit per original position',()=>{
 let visits=0;
 const tracks=[400,2000].map((count,index)=>({id:'ordinary-'+index,features:Array.from({length:count},(_,i)=>({start:i,end:i+1,get provenance(){visits++;return undefined;}}))}));
 const expected=originalProjected(tracks,state());assert.equal(visits,7200);visits=0;
 counted.resetClassificationCalls();const actual=counted.projectImportedTracks(tracks,state());
 assert.equal(counted.classificationCalls,2);assert.equal(visits,2400);assert.deepEqual(actual,expected);
 assert.equal(actual[0],tracks[0]);assert.equal(actual[1],tracks[1]);
 visits=0;counted.resetClassificationCalls();counted.sourceScopedImportedTracks(tracks,state());assert.equal(counted.classificationCalls,2);assert.equal(visits,2400);
});

test('postscope clone is reclassified when only imported provenance was filtered away',()=>{
 const current=applyAction(state(),{id:'insert',type:'edit',payload:{start:0,end:0,sequence:'GG'}});
 const track={id:'mixed',features:[feature('foreign',2,6,{assembly:'mm39',chrom:'chrX'}),feature('ordinary-valid',2,6,{imported:false})]};
 const result=projectImportedTracks([track],current);parity([track],current);
 assert.equal(result[0].features.length,1);assert.equal(result[0].features[0].id,'ordinary-valid');assert.equal(isImportedTrack(result[0]),false);
 assert.deepEqual([result[0].features[0].start,result[0].features[0].end],[2,6]);assert.equal('mappingStatus'in result[0].features[0],false);
 counted.resetClassificationCalls();assert.deepEqual(counted.projectImportedTracks([track],current),result);assert.equal(counted.classificationCalls,2,'Original plus changed scoped clone both classified');
});

test('repeated track references keep positional classifications and no cross-call provenance cache',()=>{
 const ordinary={id:'same-reference',features:[feature('mutable',2,6,{imported:false})]};
 counted.resetClassificationCalls();const first=counted.projectImportedTracks([ordinary,ordinary],state());assert.equal(counted.classificationCalls,2);assert.equal(first[0],ordinary);assert.equal(first[1],ordinary);
 ordinary.features[0].provenance={source:'User import'};
 counted.resetClassificationCalls();const next=counted.projectImportedTracks([ordinary,ordinary],state());assert.equal(counted.classificationCalls,4);assert.deepEqual(next,originalProjected([ordinary,ordinary],state()));assert.notEqual(next[0],ordinary);
 delete ordinary.features[0].provenance;
 counted.resetClassificationCalls();assert.equal(counted.projectImportedTracks([ordinary],state())[0],ordinary);assert.equal(counted.classificationCalls,1);
});

test('imported, blocked dataset, compact VCF, malformed source and map states retain exact original results',()=>{
 const tracks=[{id:'declared',source:'User import',features:[feature('one')]},
  {id:'legacy-single',features:feature('single')},
  {id:'broken',importDataset:{id:'shared',context:{coordinatePolicy:'unresolved'}},features:[feature('unresolved')]},
  {id:'blocked-peer',importDataset:{id:'shared'},features:[{...feature('variant'),details:{variantRecords:[null]}}]},
  {id:'compact',assembly:'hg38',source:'User VCF import',features:[],vcfDataset:{contigs:['chr1'],recordCount:3}},
  {id:'coerced-source',source:{},features:[feature('ordinary',0,1,{imported:false})]},
  {id:'ordinary',features:[{start:0,end:1,value:1}]}];
 const current=state(),inserted=applyAction(current,{id:'indel',type:'edit',payload:{start:3,end:4,sequence:'TT'}});
 const before=structuredClone(tracks);freeze(tracks);
 for(const scope of [current,inserted,{...inserted,browsingReference:true},{...current,genome:'mm39'},
  {...current,chrom:'chr2'},{...current,sequenceRevision:{}},{...current,sequenceRevision:undefined},
  {...current,sequenceRevision:{...current.sequenceRevision,segments:[{length:12,referenceStart:0,orientation:'-'}]}}])parity(tracks,scope);
 assert.deepEqual(tracks,before);
});

test('seeded mixed scopes and provenance retain full original output without mutation',()=>{
 let seed=613;const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed;};
 for(let iteration=0;iteration<80;iteration++){
  const current=state(),tracks=Array.from({length:3},(_,t)=>({id:'track-'+t,...(random()%4===0?{source:'User import'}:{}),features:Array.from({length:12},(_,i)=>feature('feature-'+i,random()%8,9,{imported:random()%3===0,assembly:random()%5===0?'mm39':'hg38',chrom:random()%4===0?'chr2':'chr1'}))}));
  const snapshot=structuredClone(tracks);freeze(tracks);
  const scope=random()%2?applyAction(current,{id:'edit-'+iteration,type:'edit',payload:{start:2,end:4,sequence:'T'}}):{...current,browsingReference:true};
  parity(tracks,scope);assert.deepEqual(tracks,snapshot);
 }
});

test('null inputs and sparse positional arrays retain original shape and decisions',()=>{
 parity(null,state());parity(undefined,state());const tracks=[];tracks.length=3;tracks[1]={id:'middle',features:[{start:0,end:1}]};
 const result=projectImportedTracks(tracks,state());parity(tracks,state());assert.equal(result.length,3);assert.equal(0 in result,false);assert.equal(2 in result,false);assert.equal(result[1],tracks[1]);
});
