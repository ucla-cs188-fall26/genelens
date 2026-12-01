import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {motifLaneNames,motifLaneCaption} from '../shared/motif-lane-names.js';

const hit=(label,start)=>({label,name:label,start,end:start+6,kind:'Motif prediction'});

test('names come from the hits, most frequent first',()=>{
 const features=[hit('TP53',0),hit('CTCF',10),hit('TP53',20),hit('TP53',30),hit('CTCF',40)];
 assert.deepEqual(motifLaneNames(features),[{name:'TP53',count:3},{name:'CTCF',count:2}]);
});

test('the caption names what was matched instead of only counting it',()=>{
 assert.equal(motifLaneCaption([hit('EcoRI',0)]),'EcoRI');
 assert.equal(motifLaneCaption([hit('EcoRI',0),hit('EcoRI',9)]),'EcoRI ×2');
 assert.equal(motifLaneCaption([hit('TP53',0),hit('TP53',6),hit('CTCF',12)]),'TP53 ×2, CTCF');
});

test('a dense lane stays readable and says how many were left out',()=>{
 const features=['A','B','C','D','E'].map((name,index)=>hit(name,index*6));
 assert.equal(motifLaneCaption(features),'A, B, C +2 more');
 assert.equal(motifLaneCaption(features,{shown:5}),'A, B, C, D, E');
});

test('a hit with no usable name is skipped rather than shown as blank',()=>{
 assert.deepEqual(motifLaneNames([{start:0,end:6},{label:'   ',start:6,end:12},{label:'TP53',start:12,end:18}]),[{name:'TP53',count:1}]);
 assert.equal(motifLaneCaption([{start:0,end:6}]),null);
 assert.equal(motifLaneCaption([]),null);
 assert.deepEqual(motifLaneNames(null),[]);
 assert.deepEqual(motifLaneNames(undefined),[]);
});

test('name is used when the scan recorded no separate display label',()=>{
 assert.equal(motifLaneCaption([{name:'MA0106.3',start:0,end:6}]),'MA0106.3');
});

test('the motif lane caption reaches the lane title, and other lanes are untouched',async()=>{
 const legend=await readFile(new URL('../src/evidence-legend.js',import.meta.url),'utf8');
 assert.ok(legend.includes("import {motifLaneCaption} from '../shared/motif-lane-names.js';"));
 assert.ok(legend.includes('Motifs · ${names}')||legend.includes('Motifs \\u00b7 ${names}'),'the names belong in the visible lane title');
 assert.ok(legend.includes("'Motif predictions'"),'an unnamed lane keeps its original caption');
 assert.ok(legend.includes("if(!isGeneratedAutomaticMotifTrack(track))return"),'only the generated motif lane changes');
 assert.ok(legend.includes('export function evidenceLegend(track)'),'the full scientific legend is unchanged');
});
