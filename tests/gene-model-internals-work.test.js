import test from 'node:test';
import assert from 'node:assert/strict';
import * as genes from '../shared/gene-annotation.js';
import * as display from '../shared/transcript-presentation.js';
import * as sources from '../shared/evidence-selected-source.js';
import {originalGeneAnnotation as oldGenes,originalTranscriptPresentation as oldDisplay,originalEvidenceSources as oldSources} from './helpers/gene-model-original.js';
function drain(work){const receipts=[];for(let i=0;i<100000;i++){const next=work.next();if(next.done)return {result:next.value,receipts};receipts.push(next.value);}assert.fail('Finite gene work fixture bound');}
function hold(work,phase){for(let i=0;i<100000;i++){const next=work.next();if(next.done)break;if(next.value.phase===phase)return;}assert.fail('Missing actual internal phase '+phase);}
const raw=(strand='+')=>({id:'TX',name:'Gene',start:100,end:130,strand,details:{exonStarts:'100,120,',exonEnds:'110,130,',unknown:'ORIGINAL'}});
const fixtures=()=>[
 raw('+'),raw('-'),{...raw(),details:{exonStarts:[100,'120',''],exonEnds:[110,130,'']}},
 {...raw(),details:{chromStart:100,blockStarts:'0,20,',blockSizes:'10,5,'}},
 {...raw(),structuralAnnotation:{format:'bigGenePred',exons:[{start:100,end:110,phase:2},{start:120,end:130,unknown:'KEEP'}]}},
 {...raw(),mappedSegments:[{start:0,end:10,referenceStart:100,referenceEnd:110},{start:20,end:30,referenceStart:120,referenceEnd:130}]},
 {...raw(),details:{exonStarts:[null,false,0.25,'',NaN],exonEnds:[2,3,0.75,4,5]}},{...raw(),mappedSegments:[]},{}
];

test('frozen originals and actual current exon/merge exports agree before new work APIs exist',()=>{
 for(const gene of fixtures())assert.deepEqual(genes.geneExons(gene),oldGenes.geneExons(gene));
 const records=[raw(),{...raw(),details:{exonStarts:'100,105,120',exonEnds:'103,110,130'}}];assert.deepEqual(display.mergeTranscriptDisplayRecords(records),oldDisplay.mergeTranscriptDisplayRecords(records));
});

test('legacy synchronous exports preserve native array-method and segment-getter behavior separately from source-contract work APIs',()=>{
 const make=()=>{const starts=[200];starts.filter=()=>[100];return {...raw(),details:{exonStarts:starts,exonEnds:'110'}};};assert.deepEqual(genes.geneExons(make()),oldGenes.geneExons(make()));
 function records(counter){const segment={end:10,referenceStart:100,referenceEnd:110};Object.defineProperty(segment,'start',{get(){counter.count++;return 0;}});return [{...raw(),sourceRecordId:'canonical',mappedSegments:[segment]},{...raw(),sourceRecordId:'canonical',mappedSegments:[segment]}];}
 const actual={count:0},expected={count:0};assert.deepEqual(display.mergeTranscriptDisplayRecords(records(actual)),oldDisplay.mergeTranscriptDisplayRecords(records(expected)));assert.equal(actual.count,expected.count,'legacy native sort does not pre-read a singleton coordinate');
});

test('gene exon work preserves original formats strand fractions unknown fields sparse arrays and direct bigGenePred identity',()=>{
 assert.equal(typeof genes.geneExonsWork,'function');const sparse=Array(3);sparse[1]=100;const cases=[...fixtures(),{...raw(),details:{exonStarts:sparse,exonEnds:[5,110,130]}}];
 for(const gene of cases){const actual=drain(genes.geneExonsWork(gene,{workQuantum:3}));assert.deepEqual(actual.result,oldGenes.geneExons(gene));assert.deepEqual(genes.geneExons(gene),actual.result);if(gene.structuralAnnotation?.format==='bigGenePred')assert.equal(actual.result,gene.structuralAnnotation.exons);}
});

test('gene exon numeric parsing construction and mapped cross-products cancel inside their own phase',()=>{
 assert.equal(typeof genes.geneExonsWork,'function');const gene={...raw(),details:{exonStarts:Array.from({length:40},(_,i)=>100+i*2).join(','),exonEnds:Array.from({length:40},(_,i)=>101+i*2).join(',')},mappedSegments:Array.from({length:40},(_,i)=>({start:i*2,end:i*2+1,referenceStart:100+i*2,referenceEnd:101+i*2}))};
 for(const phase of ['gene-exon-list','gene-exon-build','gene-exon-map']){let live=true;const work=genes.geneExonsWork(gene,{workQuantum:1,isCurrent:()=>live});hold(work,phase);live=false;assert.throws(()=>work.next(),{name:'AbortError'});assert.equal(work.next().done,true);}
 assert.deepEqual(drain(genes.geneExonsWork(gene,{workQuantum:7})).result,oldGenes.geneExons(gene));
});

test('gene exon malformed source behavior and work-only controls do not invent normalization',()=>{
 assert.equal(typeof genes.geneExonsWork,'function');
 for(const gene of [null,{details:{exonStarts:[Symbol('bad')]}},{structuralAnnotation:{format:'bigGenePred'},mappedSegments:[]}]){let message;try{oldGenes.geneExons(gene);}catch(error){message=error.message;}assert.ok(message);assert.throws(()=>drain(genes.geneExonsWork(gene)),error=>error.message===message);}
 for(const gene of [{structuralAnnotation:{format:'bigGenePred'}},{structuralAnnotation:{format:'bigGenePred',exons:null}}])assert.deepEqual(drain(genes.geneExonsWork(gene)).result,oldGenes.geneExons(gene));
 for(const workQuantum of [0,-1,1.5,NaN])assert.throws(()=>drain(genes.geneExonsWork({}, {workQuantum})),/positive safe integer/);
 assert.deepEqual(genes.geneExons(raw(),{workQuantum:0}),oldGenes.geneExons(raw()));
});

test('transcript merge work keeps original group insertion fragment dedup order exon preference and ties',()=>{
 assert.equal(typeof display.mergeTranscriptDisplayRecordsWork,'function');
 const segment={start:0,end:10,referenceStart:100,referenceEnd:110,unknown:'KEEP'},first={...raw(),sourceRecordId:'canonical',mappedSegments:[segment]},second={...raw(),sourceRecordId:'canonical',mappedSegments:[segment,{start:20,end:30,referenceStart:120,referenceEnd:130}],details:{exonStarts:'100,105,120',exonEnds:'103,110,130'}};
 for(const records of [[],[raw()],[raw(),raw()],[first,second,first],[{...raw(),id:'other'},first,second],fixtures()]){const expected=oldDisplay.mergeTranscriptDisplayRecords(records),actual=drain(display.mergeTranscriptDisplayRecordsWork(records,{workQuantum:2}));assert.deepEqual(actual.result,expected);assert.deepEqual(display.mergeTranscriptDisplayRecords(records),expected);}
});

test('merge work cancels within repeated fragment segment processing without partial results',()=>{
 assert.equal(typeof display.mergeTranscriptDisplayRecordsWork,'function');const records=Array.from({length:40},(_,i)=>({...raw(),sourceRecordId:'canonical',mappedSegments:[{start:i,end:i+1,referenceStart:100+i,referenceEnd:101+i}],details:{exonStarts:'100,120',exonEnds:'110,130'}}));
 for(const phase of ['gene-merge-record','gene-merge-segment']){let live=true;const work=display.mergeTranscriptDisplayRecordsWork(records,{workQuantum:1,isCurrent:()=>live});hold(work,phase);live=false;assert.throws(()=>work.next(),{name:'AbortError'});}
 assert.deepEqual(drain(display.mergeTranscriptDisplayRecordsWork(records,{workQuantum:3})).result,oldDisplay.mergeTranscriptDisplayRecords(records));
});

function source(module,live){const intent={id:'genes',source:'UCSC',assembly:'hg38',sourceTrack:'genes',kind:'genes'},token=module.createEvidenceDependencySource({intent,assembly:'hg38',workspaceId:'workspace',actorId:'actor',sessionToken:{},ledger:{owns:()=>true},isCurrent:()=>true,readScope:{workspaceId:'workspace',isCurrent:()=>true},sourceOwner:{isCurrent:live}});return {...intent,[module.EVIDENCE_DEPENDENCY_SOURCE]:token};}
const unbrand=(records,brand)=>records.map(record=>{if(!record||typeof record!=='object')return record;const copy={...record};delete copy[brand];return copy;});

test('private batch binding work retains exact source token original metadata and unregistered fallback',()=>{
 assert.equal(typeof sources.bindSelectedEvidenceRecordsWork,'function');const records=[{id:'a',details:{unknown:'KEEP'}},{id:'a'},null],track=source(sources,()=>true),originalTrack=source(oldSources,()=>true);
 const actual=drain(sources.bindSelectedEvidenceRecordsWork(records,track,{workQuantum:1})),expected=oldSources.bindSelectedEvidenceRecords(records,originalTrack);assert.deepEqual(unbrand(actual.result,sources.EVIDENCE_DEPENDENCY_SOURCE),unbrand(expected,oldSources.EVIDENCE_DEPENDENCY_SOURCE));assert.equal(actual.result[0][sources.EVIDENCE_DEPENDENCY_SOURCE],track[sources.EVIDENCE_DEPENDENCY_SOURCE]);assert.equal(actual.result[0].details,records[0].details);assert.ok(actual.receipts.some(row=>row.phase==='gene-source-bind'));
 assert.equal(drain(sources.bindSelectedEvidenceRecordsWork(records,{})).result,records);assert.equal(drain(sources.bindSelectedEvidenceRecordsWork(null,track)).result,null);
});

test('batch binding never publishes partial brands and retains original late-source fallback',()=>{
 assert.equal(typeof sources.bindSelectedEvidenceRecordsWork,'function');let live=true;const track=source(sources,()=>live),records=[{get name(){live=false;return 'retired';}},{id:'other'}];assert.equal(drain(sources.bindSelectedEvidenceRecordsWork(records,track,{workQuantum:1})).result,records);
 live=true;let current=true;const work=sources.bindSelectedEvidenceRecordsWork([{id:'a'},{id:'b'}],track,{workQuantum:1,isCurrent:()=>current});hold(work,'gene-source-bind');current=false;assert.throws(()=>work.next(),{name:'AbortError'});assert.equal(work.next().done,true);
});
