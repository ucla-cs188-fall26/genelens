import test from 'node:test';
import assert from 'node:assert/strict';
import {markAnnotationInspection,resolveAnnotationInspection} from '../shared/annotation-inspection.js';
import {initialState,applyAction} from '../shared/model.js';
import {exportAnnotationBed} from '../shared/annotation-export.js';
const note={id:'same',kind:'highlight',label:'Original',start:2,end:5};
const document=()=>({genome:'hg38',chrom:'chr1',start:100,sequence:'ACGTACGTAA',annotations:[{...note}],deletedAnnotations:[],sequenceRevision:{id:'r1',reference:{assembly:'hg38',contig:'chr1',start:100,length:10},segments:[{id:'source',offset:0,length:10,referenceStart:100,orientation:'+'}]}});
const resolve=(doc,selected=markAnnotationInspection(note,'work'),workspaceId='work')=>resolveAnnotationInspection(selected,{workspaceId,documentState:doc});
test('annotation inspection explicit type and owner prevent ordinary feature ID collision',()=>{
 const doc=document();assert.equal(resolve(doc,{...note,kind:'Gene'}),null);
 assert.equal(resolve(doc,markAnnotationInspection(note,'other')).status,'unavailable');
 assert.equal(markAnnotationInspection(note,undefined),note);
});
test('annotation inspection derives current rename/reanchor/status rather than detached snapshot',()=>{
 const doc=document();doc.annotations[0]={...note,label:'Remote renamed',start:3,end:7,hidden:true,status:'resolved'};
 const result=resolve(doc);assert.equal(result.annotation.label,'Remote renamed');assert.equal(result.start,3);assert.equal(result.end,7);assert.equal(result.annotation.hidden,true);
 assert.deepEqual(result.referenceTarget,{assembly:'hg38',contig:'chr1',start:103,end:107});
});
test('annotation inspection deletion undo redo and explicit restoration follow the current document',()=>{
 const doc=document();doc.annotations=[];doc.deletedAnnotations=[note];assert.equal(resolve(doc).status,'deleted');assert.equal(resolve(doc).referenceTarget,undefined);
 doc.annotations=[{...note,start:4,end:8}];assert.equal(resolve(doc).start,4);
 doc.annotations=[];assert.equal(resolve(doc).status,'deleted');doc.deletedAnnotations=[];assert.equal(resolve(doc).status,'unavailable');
});
test('annotation inspection canonical document ignores picked fragment/source origin and unrelated browsed locus',()=>{
 const doc=document(),selected={...markAnnotationInspection(note,'work'),start:999,end:1000,genome:'hg19',chrom:'chrX',fragmentIndex:2};
 const result=resolve(doc,selected);assert.equal(result.start,2);assert.equal(result.contig,'chr1');assert.equal(result.localTarget.absoluteStart,102);
 const historical=document();historical.annotations[0].label='Historical';assert.equal(resolve(historical).annotation.label,'Historical');assert.equal(resolve(doc).annotation.label,'Original');
});
test('annotation inspection reference anchor determines actual cross-assembly/contig outgoing identity',()=>{
 const doc=document();doc.annotations[0]={...note,start:5,end:9,anchor:{domain:'reference',kind:'interval',assembly:'hg19',contig:'chr11',start:500,end:520}};
 const result=resolve(doc);assert.equal(result.localTarget,null);assert.deepEqual(result.referenceTarget,{assembly:'hg19',contig:'chr11',start:500,end:520});
 const url=new URL(result.ucscUrl);assert.equal(url.searchParams.get('db'),'hg19');assert.equal(url.searchParams.get('position'),'chr11:501-520');
});
test('annotation inspection project boundary readouts preserve zero/interior/final and nonzero origin',()=>{
 for(const boundary of [0,5,10])for(const strand of ['+','-']){
  const doc=document();doc.annotations=[{...note,kind:'pin',start:boundary,end:boundary,anchor:{kind:'boundary',domain:'project',strand}}];
  const result=resolve(doc);assert.equal(result.start,boundary);assert.equal(result.end,boundary);assert.equal(result.localTarget.absoluteStart,100+boundary);
  assert.ok(result.referenceTarget.end>result.referenceTarget.start);assert.ok(result.referenceTarget.end<=110);
  assert.match(result.boundaryLabel,boundary===0?/Before/:boundary===10?/After/:/Between 5 and 6/);
 }
});
test('annotation inspection retains useful project framing but no fabricated custom or inserted mapping',()=>{
 const doc=document();doc.genome='custom';let result=resolve(doc);assert.ok(result.localTarget);assert.equal(result.referenceTarget,null);
 doc.genome='hg38';doc.sequenceRevision.segments=[{id:'source',offset:0,length:3,referenceStart:100},{id:'insert',offset:0,length:3,referenceStart:null},{id:'source',offset:3,length:4,referenceStart:103}];
 result=resolve(doc);assert.equal(result.referenceTarget,null);assert.equal(result.localTarget.start,2);
 doc.annotations=[{...note,kind:'pin',start:3,end:3,anchor:{kind:'boundary'}}];assert.equal(resolve(doc).referenceTarget,null);
});
test('annotation inspection discontiguous reference mapping and invalid endpoints disable guessed reference actions',()=>{
 const doc=document();doc.sequenceRevision.segments=[{id:'source',offset:0,length:3,referenceStart:100},{id:'source',offset:8,length:7,referenceStart:108}];
 assert.equal(resolve(doc).referenceTarget,null);
 doc.annotations[0]={...note,start:-1};assert.equal(resolve(doc).status,'unavailable');
});
test('real model interior insertion is included by established anchor affinity without fabricated reference mapping',()=>{
 let doc=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:100,sequence:'ACGTACGTAA',source:'UCSC'}});
 doc=applyAction(doc,{id:'anchored',type:'annotation',payload:{kind:'highlight',start:2,end:8,label:'Anchored'}});
 const selected=markAnnotationInspection(doc.annotations[0],'work');
 doc=applyAction(doc,{id:'insert',type:'edit',payload:{start:5,end:5,sequence:'GG'}});
 const result=resolve(doc,selected);assert.deepEqual(result.fragments,[{start:2,end:10}]);assert.equal(result.coveredBases,8);
 assert.equal(result.referenceTarget,null);
 const rows=exportAnnotationBed(doc,'work').split('\n').filter(line=>line&&!line.startsWith('#')).map(line=>line.split('\t').slice(0,3));
 assert.deepEqual(rows,[['project-work','2','10']]);
});
test('real model unequal replacement preserves disjoint surviving anchor pieces and source export gaps',()=>{
 let doc=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:100,sequence:'ACGTACGTAA',source:'UCSC'}});
 doc=applyAction(doc,{id:'anchored',type:'annotation',payload:{kind:'highlight',start:2,end:8,label:'Anchored'}});
 const selected=markAnnotationInspection(doc.annotations[0],'work');
 doc=applyAction(doc,{id:'replace',type:'edit',payload:{start:4,end:6,sequence:'TTT'}});
 const result=resolve(doc,selected);assert.deepEqual(result.fragments,[{start:2,end:4},{start:7,end:9}]);assert.equal(result.coveredBases,4);assert.equal(result.referenceTarget,null);
 const rows=exportAnnotationBed(doc,'work').split('\n').filter(line=>line&&!line.startsWith('#')).map(line=>line.split('\t').slice(0,3));
 assert.deepEqual(rows,[['chr1','102','104'],['chr1','106','108']]);
});
test('real model deletion keeps source gaps explicit in export and disables a single reference interval',()=>{
 let doc=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:100,sequence:'ACGTACGTAA',source:'UCSC'}});
 doc=applyAction(doc,{id:'anchored',type:'annotation',payload:{kind:'highlight',start:2,end:8,label:'Anchored'}});
 const selected=markAnnotationInspection(doc.annotations[0],'work');
 doc=applyAction(doc,{id:'delete',type:'edit',payload:{start:4,end:6,sequence:''}});
 const result=resolve(doc,selected);assert.deepEqual(result.fragments,[{start:2,end:6}]);assert.equal(result.coveredBases,4);assert.equal(result.referenceTarget,null);
 const rows=exportAnnotationBed(doc,'work').split('\n').filter(line=>line&&!line.startsWith('#')).map(line=>line.split('\t').slice(0,3));
 assert.deepEqual(rows,[['chr1','102','104'],['chr1','106','108']]);
});
test('annotation inspection missing or malformed document mappings are unavailable rather than throwing',()=>{
 for(const doc of [null,undefined,{}, {...document(),annotations:[null]}, {...document(),sequenceRevision:{segments:null}}])assert.equal(resolve(doc).status,'unavailable');
});
