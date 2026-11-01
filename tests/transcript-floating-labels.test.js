import test from 'node:test';
import assert from 'node:assert/strict';
import {transcriptFloatingLabels} from '../shared/transcript-floating-labels.js';
const part=(start,end,ordinal)=>({start,end,details:{exonOrdinal:ordinal}}),view={min:0,max:120,span:120};
test('CDS and UTR pieces share an exon label and declared adjacent exons have an intron label',()=>{
 assert.deepEqual(transcriptFloatingLabels([part(20,30,1),part(30,40,1),part(60,90,2),part(90,100,2)],view).map(({text,start,end})=>({text,start,end})),[{text:'Exon 1',start:20,end:40},{text:'Intron',start:40,end:60},{text:'Exon 2',start:60,end:100}]);
});
test('negative-strand source ordinals remain correct',()=>{
 assert.deepEqual(transcriptFloatingLabels([part(20,40,2),part(60,100,1)],view).map(p=>p.text),['Exon 2','Intron','Exon 1']);
});
test('missing exons and mapped edit gaps never become invented introns',()=>{
 assert.equal(transcriptFloatingLabels([part(20,40,1),part(60,100,3)],view).some(p=>p.kind==='Intron'),false);
 assert.equal(transcriptFloatingLabels([part(20,40,1),part(60,100,2)],{...view,mapped:true}).some(p=>p.kind==='Intron'),false);
});
test('labels clip to actual viewport and omit parts too narrow to read',()=>{
 assert.deepEqual(transcriptFloatingLabels([part(20,40,1),part(60,100,2)],{min:35,max:80,span:45}).map(({start,end})=>[start,end]),[[35,40],[40,60],[60,80]]);
 assert.deepEqual(transcriptFloatingLabels([part(20,21,1)],view),[]);
});
