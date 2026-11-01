import test from 'node:test';
import assert from 'node:assert/strict';
import {transcriptFloatingLabels} from '../shared/transcript-floating-labels.js';
const view={min:0,max:120};
test('one transcript name replaces per-exon/intron prose without changing source records',()=>{
 const gene={name:'HBB',start:20,end:100,details:{transcriptModel:{id:'ENST1',exons:[{start:20,end:40},{start:60,end:100}]}}};
 const before=structuredClone(gene);
 assert.deepEqual(transcriptFloatingLabels(gene,view),[{kind:'Transcript',start:20,end:100,text:'HBB'}]);
 assert.deepEqual(gene,before);
});
test('labels use only the visible transcript span and omit foreign windows',()=>{
 const gene={name:'HBB',start:20,end:100};
 assert.deepEqual(transcriptFloatingLabels(gene,{min:35,max:80}),[{kind:'Transcript',start:35,end:80,text:'HBB'}]);
 assert.deepEqual(transcriptFloatingLabels(gene,{min:100,max:120}),[]);
});
test('unnamed transcripts use their supplied identifier rather than inventing biological labels',()=>{
 assert.equal(transcriptFloatingLabels({start:0,end:10,transcriptId:'ENST1'},view)[0].text,'ENST1');
 assert.deepEqual(transcriptFloatingLabels({start:0,end:10},view),[]);
});
