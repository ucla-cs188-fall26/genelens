import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {customGeneOverview,aggregateWorkingGeneBins} from '../shared/custom-gene-overview.js';
import {atlasGeneDensity} from '../shared/atlas-gene-density.js';
import {parseImport} from '../shared/import-format.js';
import {partitionImportedRecords} from '../shared/import-source-context.js';
const load=tracks=>applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'local',start:100,sequence:'A'.repeat(20),tracks}});
const genes=()=>[{id:'observed',kind:'genes',label:'SIMULATED observed genes',source:'SIMULATED source',sourceVersion:'v1',features:[{id:'gene-one',name:'Same',start:102,end:108,strand:'-'}]}];

test('custom observed overview retains absolute source records and density evidence before individual cap',()=>{
 const tracks=genes();tracks.push({...tracks[0],id:'second',features:[{...tracks[0].features[0],id:'other',start:110,end:115}]});const state=load(tracks),before=JSON.stringify(state),overview=customGeneOverview(state,{limit:1});assert.equal(overview.coordinateOrigin,100);assert.equal(overview.size,20);assert.deepEqual([overview.genes[0].start,overview.genes[0].end],[102,108]);assert.equal(overview.genes[0].track,'observed');assert.equal(overview.genes[0].sourceVersion,'v1');assert.equal(overview.genes[0].strand,'-');assert.equal(overview.counts.mappedSources,2);assert.equal(overview.counts.omittedFragments,1);assert.ok(overview.bins.some(bin=>bin.start>=110&&bin.geneCount===1));assert.ok(atlasGeneDensity(overview).some(summary=>summary.start>=110));assert.equal(JSON.stringify(state),before);
});

test('real construct unequal edit projects disjoint gene fragments without coloring replacement gap',()=>{
 const state=load(genes()),edited=applyAction(state,{id:'replacement',type:'edit',payload:{start:4,end:6,sequence:'TTT'}}),overview=customGeneOverview(edited);assert.deepEqual(overview.genes.map(gene=>[gene.start,gene.end]),[[102,104],[107,109]]);assert.equal(overview.counts.mappedSources,1);assert.equal(new Set(overview.genes.map(gene=>gene.sourceIdentity)).size,1);assert.ok(!overview.bins.some(bin=>bin.start>=104&&bin.end<=107&&bin.coverage>0));const hidden=customGeneOverview({...edited,overlays:{observed:false}});assert.equal(hidden.genes.length,0);
 const inserted=customGeneOverview(applyAction(state,{id:'insert',type:'edit',payload:{start:4,end:4,sequence:'TT'}}));assert.deepEqual(inserted.genes.map(gene=>[gene.start,gene.end]),[[102,104],[106,110]]);const deleted=customGeneOverview(applyAction(state,{id:'delete',type:'edit',payload:{start:4,end:6,sequence:''}}));assert.equal(deleted.genes.reduce((sum,gene)=>sum+gene.end-gene.start,0),4);assert.equal(deleted.counts.mappedSources,1);
});

test('real custom GFF import includes explicit genes and assembled transcripts but not bare interval predictions',()=>{
 const text='local\tSIMULATED\tgene\t103\t108\t.\t-\t.\tID=gene1;Name=Named\nlocal\tSIMULATED\tmRNA\t103\t108\t.\t-\t.\tID=tx1;Parent=gene1\nlocal\tSIMULATED\texon\t103\t108\t.\t-\t.\tID=ex1;Parent=tx1';const parsed=parseImport(text,{format:'gff3',assembly:'custom',contigs:{local:120},minimums:{local:100}}),context={assembly:'custom',coordinatePolicy:'declared-assembly',textHash:'SIMULATED-hash',name:'SIMULATED imported GFF',format:'gff3'},tracks=partitionImportedRecords(parsed,context,'dataset'),state=load(tracks),overview=customGeneOverview(state);assert.ok(overview.genes.length>=2);assert.ok(overview.genes.every(gene=>gene.start===102&&gene.end===108&&gene.track===tracks[0].id));assert.ok(overview.genes.some(gene=>gene.details?.featureType==='transcript-model'));assert.equal(customGeneOverview(load([{id:'interval',kind:'custom',features:[{name:'Not inferred gene',start:102,end:108}]}])).genes.length,0);
 const reversed={...state,sequenceRevision:{...state.sequenceRevision,segments:state.sequenceRevision.segments.map(segment=>({...segment,orientation:'-'}))}},unavailable=customGeneOverview(reversed);assert.equal(unavailable.genes.length,0);assert.ok(unavailable.counts.unavailableRecords>0);assert.ok(unavailable.warnings.some(message=>message.includes('map unavailable')));
 const edited=applyAction(state,{id:'import-gap',type:'edit',payload:{start:4,end:6,sequence:'TTT'}}),fragments=customGeneOverview(edited).genes,source=fragments.find(gene=>gene.details?.featureType==='transcript-model'),group=fragments.filter(gene=>gene.sourceIdentity===source.sourceIdentity);assert.deepEqual(group.map(gene=>[gene.start,gene.end]),[[102,104],[107,109]]);assert.deepEqual(group.map(gene=>[gene.fragmentIndex,gene.fragmentCount]),[[0,2],[1,2]]);assert.equal(group[0].anchor.start0,102);
});

test('object-valued records normalize without mutation and explicit foreign invalid unmapped evidence stays diagnosed',()=>{
 const tracks=[{id:'object',kind:'genes',features:{id:'one',name:'Observed',start:102,end:104}},{id:'foreign',kind:'genes',features:[{id:'foreign',start:102,end:104,chrom:'other'}]},{id:'invalid',kind:'genes',features:[{id:'bad',start:'102',end:104}]},{id:'unmapped',kind:'genes',features:[{id:'gone',start:102,end:104,mappingStatus:'unmapped'}]}],state=load(tracks),before=JSON.stringify(state),overview=customGeneOverview(state);assert.equal(overview.genes.length,1);assert.equal(overview.genes[0].track,'object');assert.equal(overview.counts.foreignRecords,1);assert.equal(overview.counts.invalidOrOutsideRecords,1);assert.equal(overview.counts.unmappedRecords,1);assert.equal(overview.truncated,true);assert.equal(JSON.stringify(state),before);
});

test('same-named observed sources remain distinct while fragments count once within density bin',()=>{
 const overview={genome:'custom',chrom:'local',size:20,coordinateOrigin:100,coordinateDomain:'project',genes:[{name:'Same',sourceIdentity:'a',start:100,end:104},{name:'Same',sourceIdentity:'a',start:106,end:108},{name:'Same',sourceIdentity:'b',start:100,end:108}]},density=atlasGeneDensity(overview,1);assert.equal(density[0].start,100);assert.equal(density[0].end,120);assert.equal(density[0].geneCount,2);assert.equal(density[0].coverage,.4);
 assert.match(density[0].name,/2 observed gene\/transcript source records/);assert.doesNotMatch(density[0].name,/2 observed genes/);
});

test('contradictory source declarations and stale evidence cannot masquerade as current local genes',()=>{
 const good={id:'good',kind:'genes',features:[{id:'one',start:102,end:108}]},tracks=[good,{...good,id:'conflict',assembly:'hg38',features:[{id:'two',genome:'custom',start:102,end:108}]},{...good,id:'scope',sourceScope:{contig:'other'}},{...good,id:'unknown',assembly:null},{...good,id:'stale',status:'stale'},{...good,id:'hidden-partial',truncated:true}],state=load(tracks),overview=customGeneOverview({...state,overlays:{'hidden-partial':false}});assert.equal(overview.genes.length,1);assert.equal(overview.genes[0].track,'good');assert.equal(overview.counts.foreignRecords,2);assert.equal(overview.counts.unmappedRecords,1);assert.equal(overview.counts.unavailableRecords,1);const onlyGood=customGeneOverview(load([good,{id:'unrelated',kind:'custom',truncated:true,features:[{start:102,end:104}]}]));assert.equal(onlyGood.truncated,false);
});

test('full-evidence aggregation returns only bounded scalar bins, never rich members before display cap',()=>{
 const genes=Array.from({length:1000},(_,index)=>({sourceIdentity:`source-${index}`,start:100,end:120,details:{scientificRecord:'retained elsewhere'}})),bins=aggregateWorkingGeneBins(genes,100,20);assert.equal(bins.length,20);assert.ok(bins.every(bin=>bin.geneCount===1000&&bin.coverage===1));assert.deepEqual(Object.keys(bins[0]).sort(),['coverage','end','geneCount','start']);
});
