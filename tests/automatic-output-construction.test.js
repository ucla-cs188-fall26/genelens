import test from 'node:test';
import assert from 'node:assert/strict';
import {runAutomaticAnalysis} from '../shared/automatic-analysis.js';
import {automaticOutputConstructionWork} from '../shared/automatic-output-construction.js';
const drain=(value,options)=>{const work=automaticOutputConstructionWork(value,options);let slices=0;for(;;){const next=work.next();if(next.done)return {counts:next.value,slices};slices++;}};
test('original actual Automatic output has stable bounded census without modifying science or source',()=>{
 const input={owner:'actual-owner',domain:'project',state:{genome:'custom',chrom:'source',start:100,sequence:'GAATTC'+'C'.repeat(54),reference:'GAATTC'+'C'.repeat(54)},settings:{motifs:true,collection:'restriction-v1',orfs:true,orfMinLength:30,guides:true,primers:true,primerLength:20}},result=runAutomaticAnalysis(input),before=structuredClone(result),first=drain(result,{workQuantum:8}),copy=structuredClone(result),second=drain(copy,{workQuantum:8,freeze:true});
 assert.deepEqual(result,before);assert.deepEqual(first.counts,second.counts);assert.ok(first.slices>0);assert.ok(first.counts.bytes>0);assert.ok(first.counts.objects>0);assert.ok(Object.isFrozen(copy));assert.ok(Object.isFrozen(copy.source));assert.deepEqual(copy,before);assert.deepEqual(result.motifs.hits.map(hit=>[hit.name,hit.start,hit.end]),[['EcoRI',0,6]]);
});
test('one transferred graph counts shared backing once while preserving original alias and scalar semantics',()=>{
 const shared={engine:'original',zero:-0,missing:undefined,notFinite:NaN},value={first:shared,second:shared};value.self=value;const {counts}=drain(value,{workQuantum:1,freeze:true});assert.equal(counts.objects,2);assert.equal(value.first,value.second);assert.equal(value.self,value);assert.ok(Object.is(value.first.zero,-0));assert.ok(Number.isNaN(value.first.notFinite));assert.equal(value.first.missing,undefined);assert.ok(Object.isFrozen(shared));
});
test('retirement and unsupported descriptors fail without reading accessors or inventing a source',()=>{
 let current=true,reads=0;const value={};Object.defineProperty(value,'getter',{enumerable:true,get(){reads++;return 'unread';}});assert.throws(()=>drain(value),/unsupported structured data/);assert.equal(reads,0);const work=automaticOutputConstructionWork({original:{value:'kept'}},{workQuantum:1,isCurrent:()=>current});assert.equal(work.next().done,false);current=false;assert.throws(()=>work.next(),error=>error.name==='AbortError');assert.throws(()=>drain({sparse:[,1]}),/unsupported structured data/);
});
