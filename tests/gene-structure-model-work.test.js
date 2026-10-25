import test from 'node:test';
import assert from 'node:assert/strict';
import * as models from '../src/gene-structure-model-work.js';
import {originalGeneCatalogue} from './helpers/gene-catalogue-original.js';
import {prioritizeTranscripts} from '../shared/transcript-display.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
function drain(work){const receipts=[];for(let i=0;i<100000;i++){const next=work.next();if(next.done)return {result:next.value,receipts};receipts.push(next.value);}assert.fail('Finite catalogue fixture bound');}
function hold(work,phase){for(let i=0;i<100000;i++){const next=work.next();if(next.done)break;if(next.value.phase===phase)return;}assert.fail('Missing internal catalogue phase '+phase);}
const gene=(id,start,end,extra={})=>({id,name:id,start,end,strand:'+',details:{exonStarts:`${start},`,exonEnds:`${end},`,unknown:'KEEP'},...extra});
const input=()=>({state:{genome:'hg38',chrom:'chr1',overlays:{}},view:{center:50,span:100},data:{tracks:[{id:'genes',kind:'genes',source:'UCSC',sourceVersion:'v1',features:[gene('TX',10,20),gene('OTHER',80,90)]}]},chromosomeOverview:{genome:'hg38',chrom:'chr1',sourceVersion:'overview-v1',track:{id:'overview',source:'UCSC'},genes:[gene('OVERVIEW',30,40)]}});
function run(value,options={workQuantum:3}){const source=drain(models.collectGeneStructureModelsWork(value,options)),view=drain(models.projectGeneStructureModelsWork(source.result,{min:value.view.center-value.view.span/2,max:value.view.center+value.view.span/2,center:value.view.center,selected:value.selected},options));return {result:view.result,receipts:[...source.receipts,...view.receipts]};}

test('catalogue work preserves literal original overview/track symbol/provenance collection and exact final order',()=>{
 const value=input(),gate={isCurrent:()=>true};value.data.tracks[0][AUTOMATIC_PRESENTATION_GATE]=gate;value.data.tracks.push({id:'evidence',kind:'custom',features:[gene('NOT-GENE',1,2)]});
 const actual=run(value,{workQuantum:1}),expected=originalGeneCatalogue(value);assert.deepEqual(actual.result.genes,expected);assert.deepEqual(actual.result.displayed,prioritizeTranscripts(expected,null,2));assert.equal(actual.result.genes.find(model=>model.id==='TX')[AUTOMATIC_PRESENTATION_GATE],gate);
 for(const phase of ['gene-catalogue-overview','gene-catalogue-track','gene-catalogue-record','gene-catalogue-span','gene-catalogue-sort'])assert.ok(actual.receipts.some(row=>row.phase===phase),phase);
});

test('catalogue work respects source filters duplicate fragments sparse inputs unknown metadata and full selected ordering',()=>{
 for(const change of [value=>{value.state.overlays.genes=false;},value=>{value.state.overlays.overview=false;},value=>{value.chromosomeOverview.chrom='chr2';},value=>{value.selected=gene('OTHER',80,90,{transcriptSource:{track:'genes',source:'UCSC',sourceVersion:'v1'}});},value=>{value.data.tracks[0].features.push(gene('TX-fragment',12,18,{sourceRecordId:'TX',mappedSegments:[{start:12,end:18,referenceStart:12,referenceEnd:18}]}));}]){const value=input();change(value);const actual=run(value),expected=originalGeneCatalogue(value);assert.deepEqual(actual.result.genes,expected);assert.deepEqual(actual.result.displayed,prioritizeTranscripts(expected,value.selected,2));}
 const value=input(),features=Array(3);features[1]=gene('SPARSE',1,3);value.data.tracks[0].features=features;assert.deepEqual(run(value).result.genes,originalGeneCatalogue(value));
});

test('view sorting preserves native stable ties and unusual comparator fallback without model dropping',()=>{
 for(const records of [[gene('L',10,20),gene('R',80,90),gene('TIE',10,20)],[gene('STRING','10','20'),gene('NORMAL',30,40)],[gene('INVALID',NaN,20),gene('NORMAL',30,40)]]){const expected=records.filter(model=>model.end>0&&model.start<100).sort((a,b)=>Math.abs((a.start+a.end)/2-50)-Math.abs((b.start+b.end)/2-50));const actual=drain(models.projectGeneStructureModelsWork(records,{min:0,max:100,center:50},{workQuantum:1}));assert.deepEqual(actual.result.genes,expected);}
});

test('collection span and sort retirement returns no partial ready catalogue',()=>{
 const value=input();value.data.tracks[0].features=Array.from({length:60},(_,index)=>gene('G'+index,index,index+1));
 for(const phase of ['gene-catalogue-overview','gene-catalogue-track','gene-catalogue-record']){let live=true;const work=models.collectGeneStructureModelsWork(value,{workQuantum:1,isCurrent:()=>live});hold(work,phase);live=false;assert.throws(()=>work.next(),{name:'AbortError'});}
 const catalogue=drain(models.collectGeneStructureModelsWork(value)).result;
 for(const phase of ['gene-catalogue-span','gene-catalogue-sort']){let live=true;const work=models.projectGeneStructureModelsWork(catalogue,{min:0,max:100,center:50},{workQuantum:1,isCurrent:()=>live});hold(work,phase);live=false;assert.throws(()=>work.next(),{name:'AbortError'});}
});

test('sparse overview preserves original spread-of-mapped-array malformed failure instead of dropping missing models',()=>{
 const value=input();value.chromosomeOverview.genes=new Array(2);value.chromosomeOverview.genes[1]=gene('PRESENT',1,2);
 let original;try{originalGeneCatalogue(value);}catch(error){original=error;}
 assert.ok(original);assert.throws(()=>run(value),error=>error.constructor===original.constructor&&error.message===original.message);
});
