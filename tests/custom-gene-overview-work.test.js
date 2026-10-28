import test from 'node:test';
import assert from 'node:assert/strict';
import {customGeneOverview} from '../shared/custom-gene-overview.js';
import {prepareCustomGeneOverviewWork} from '../shared/custom-gene-overview-work.js';
import {projectImportedTracks,partitionImportedRecords} from '../shared/import-source-context.js';
import {parseImport} from '../shared/import-format.js';
import {initialState,applyAction} from '../shared/model.js';
import {createProjectionWorkScope} from '../shared/projection-work.js';
const records=track=>Array.isArray(track?.features)?track.features:track?.features&&typeof track.features==='object'?[track.features]:[];
function workFor(state,options={},scope=createProjectionWorkScope({workQuantum:17})){const canonical=(state.tracks||[]).map(track=>({...track,features:records(track)}));return prepareCustomGeneOverviewWork(state,canonical,projectImportedTracks(canonical,state),options,scope);}
function run(work){let next,yields=0;do{next=work.next();if(!next.done)yields++;}while(!next.done);return {value:next.value,yields};}
function state(tracks){return {genome:'custom',chrom:'local',start:100,sequence:'ACGT'.repeat(50),reference:'ACGT'.repeat(50),tracks,overlays:{}};}
test('complete projected overview work matches original warnings, mapped fragments, foreign and hidden records',()=>{
 const details=JSON.parse('{"unknown":9007199254740993,"__proto__":{"retained":true}}'),features=[{id:'a',start:101,end:108,details,mappedSegments:[{start:101,end:103},{start:105,end:108}]},{id:'b',start:102,end:109,chrom:'foreign'},{id:'c',start:102,end:109,genome:null},{id:'d',start:102,end:109,mappingStatus:'stale'},{id:'e',start:109,end:109},{id:'a',start:112,end:116,details}];
 const input=state([{id:'genes',kind:'genes',source:'SIMULATED',features},{id:'error',kind:'genes',status:'failed',error:'Original error',features:[{start:120,end:130}]},{id:'hidden',kind:'genes',features:[{start:110,end:115}]}]);input.overlays.hidden=false;
 const before=structuredClone(input),actual=run(workFor(input));assert.deepEqual(actual.value.overview,customGeneOverview(input));assert.ok(actual.yields>0);assert.equal(actual.value.completeGenes.length,3);assert.equal(actual.value.completeGenes[0].details,details);assert.deepEqual(input,before);
});
test('all scientific fragments remain available beyond the existing overview geometry limit',()=>{
 const input=state([{id:'all',kind:'genes',features:Array.from({length:5001},(_,i)=>({id:'gene-'+i,start:101+i%100,end:102+i%100,details:{originalIndex:i}}))}]);
 const actual=run(workFor(input));assert.deepEqual(actual.value.overview,customGeneOverview(input));assert.equal(actual.value.overview.genes.length,4000);assert.equal(actual.value.completeGenes.length,5001);assert.equal(actual.value.completeGenes.at(-1).details.originalIndex,5000);assert.equal(actual.value.overview.counts.omittedFragments,1001);assert.ok(actual.yields>1000);
});
test('cooperative overview preserves real imported transcript gaps and unavailable map outcomes',()=>{
 const text='local\tSIMULATED\tgene\t103\t108\t.\t+\t.\tID=gene1\nlocal\tSIMULATED\tmRNA\t103\t108\t.\t+\t.\tID=tx1;Parent=gene1\nlocal\tSIMULATED\texon\t103\t108\t.\t+\t.\tParent=tx1',parsed=parseImport(text,{format:'gff3',assembly:'custom',contigs:{local:120},minimums:{local:100}}),tracks=partitionImportedRecords(parsed,{assembly:'custom',coordinatePolicy:'declared-assembly',textHash:'SIMULATED',name:'original',format:'gff3'},'original');
 const loaded=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'local',start:100,sequence:'A'.repeat(20),tracks}}),edited=applyAction(loaded,{id:'edit',type:'edit',payload:{start:4,end:6,sequence:'TTT'}}),unavailable={...loaded,sequenceRevision:{...loaded.sequenceRevision,segments:loaded.sequenceRevision.segments.map(segment=>({...segment,orientation:'-'}))}};
 for(const input of [loaded,edited,unavailable])assert.deepEqual(run(workFor(input)).value.overview,customGeneOverview(input));
});
test('cooperative metadata copying can retire without mutating the original feature or emitting a partial source',()=>{
 let live=true;const feature={id:'wide',start:101,end:110,...Object.fromEntries(Array.from({length:500},(_,i)=>['unknown'+i,i]))},input=state([{id:'wide',kind:'genes',features:[feature]}]),before=structuredClone(input),work=workFor(input,{},createProjectionWorkScope({workQuantum:5,isCurrent:()=>live}));
 let next;do{next=work.next();assert.equal(next.done,false);}while(next.value.phase!=='working-gene-metadata');live=false;assert.throws(()=>work.next(),{name:'AbortError'});assert.deepEqual(input,before);
});

test('source completeness retains empty partial and unavailable gene tracks separately from geometry limits',()=>{
 const cases=[
  [{id:'empty',kind:'genes',features:[],partial:true},'partial',1,0],
  [{id:'empty',kind:'genes',features:[],completeness:{complete:false}},'partial',1,0],
  [{id:'empty',kind:'genes',features:[],viewportCoverage:{partial:true}},'partial',1,0],
  [{id:'empty',kind:'genes',features:[],status:'unavailable'},'unavailable',0,1],
  [{id:'empty',kind:'genes',features:[],completeness:{complete:true}},'complete',0,0],
 ];
 for(const [track,status,partialTracks,unavailableTracks]of cases){const input=state([track]),before=structuredClone(input),actual=run(workFor(input)).value.overview;assert.deepEqual(actual,customGeneOverview(input));assert.equal(actual.sourceCompleteness?.status,status);assert.equal(actual.sourceCompleteness.complete,status==='complete');assert.equal(actual.sourceCompleteness.enabledGeneTracks,1);assert.equal(actual.sourceCompleteness.partialGeneTracks,partialTracks);assert.equal(actual.sourceCompleteness.unavailableGeneTracks,unavailableTracks);assert.equal(actual.sourceCompleteness.suppliedRecords,0);assert.equal(actual.truncated,status!=='complete');assert.equal(actual.sources.length,1);assert.deepEqual(input,before);}
 const many=state([{id:'many',kind:'genes',features:Array.from({length:4001},(_,i)=>({id:String(i),start:101,end:102}))}]);const overview=run(workFor(many)).value.overview;assert.equal(overview.truncated,true);assert.equal(overview.sourceCompleteness.complete,true);assert.equal(overview.sourceCompleteness.suppliedRecords,4001);assert.equal(overview.counts.omittedFragments,1);
 const hidden=state([{id:'hidden',kind:'genes',features:[],status:'unavailable'},{id:'known',kind:'genes',features:[]}]);hidden.overlays.hidden=false;assert.equal(run(workFor(hidden)).value.overview.sourceCompleteness.status,'complete');
});


test('source completeness distinguishes missing sources, mixed failures and scoped undisplayed records',()=>{
 for(const [input,status,enabled]of [[state([]),'unavailable',0],[state([{id:'bad',kind:'genes',status:'failed',features:[]},{id:'known',kind:'genes',features:[]}]),'partial',2],[state([{id:'foreign',kind:'genes',features:[{id:'x',start:101,end:103,chrom:'other'}]}]),'partial',1]]){const actual=run(workFor(input)).value.overview;assert.deepEqual(actual,customGeneOverview(input));assert.equal(actual.sourceCompleteness.status,status);assert.equal(actual.sourceCompleteness.complete,false);assert.equal(actual.sourceCompleteness.enabledGeneTracks,enabled);assert.equal(actual.sourceCompleteness.scope,'current-supplied-gene-annotations');}
});

test('known shadowed original identity remains explicitly partial without changing original geometry or diagnostic counts',()=>{
 for(const track of [{kind:'genes',features:[{id:'shadowed',start:101,end:103}]},{kind:'custom',features:[{id:'shadowed',start:101,end:103,details:{featureType:'gene'}}]}]){const input=state([null,track,{id:'real',kind:'genes',features:[{id:'visible',start:110,end:115}]}]),before=structuredClone(input),actual=run(workFor(input)).value.overview;assert.deepEqual(actual,customGeneOverview(input));assert.deepEqual(actual.genes.map(row=>row.sourceRecordId),['visible']);assert.equal(actual.counts.observedRecords,1);assert.equal(actual.counts.mappedSources,1);assert.equal(actual.counts.totalFragments,1);assert.equal(actual.counts.omittedFragments,0);assert.equal(actual.sourceCompleteness.status,'partial');assert.equal(actual.sourceCompleteness.complete,false);assert.equal(actual.sourceCompleteness.suppliedRecords,2);assert.equal(actual.sourceCompleteness.ambiguousGeneTracks,1);assert.equal(actual.sourceCompleteness.knownShadowedRecords,1);assert.equal(actual.sourceCompleteness.undisplayedRecords,1);assert.equal(actual.sourceCompleteness.ambiguityReason,'duplicate-track-identity-original-first-match');assert.deepEqual(input,before);}
 const duplicate=state([{id:'same',kind:'genes',features:[{id:'a',start:101,end:103}]},{id:'same',kind:'genes',features:[{id:'b',start:104,end:106}]}]),actual=run(workFor(duplicate)).value.overview;assert.deepEqual(actual,customGeneOverview(duplicate));assert.deepEqual(actual.genes.map(row=>row.sourceRecordId),['a','b']);assert.equal(actual.sourceCompleteness.status,'partial');assert.equal(actual.sourceCompleteness.ambiguousGeneTracks,2);assert.equal(actual.sourceCompleteness.knownShadowedRecords,0);assert.equal(actual.sourceCompleteness.suppliedRecords,2);
});
