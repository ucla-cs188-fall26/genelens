import {test} from 'node:test';
import assert from 'node:assert/strict';
import {locationPreview,locationPreviewIssue} from '../shared/location-preview.js';
const chromosomes=[{name:'chr11',size:10000}];
test('local preview preserves inclusive displayed coordinates without navigating',()=>{
  assert.deepEqual(locationPreview('chr11:1,001-1,010',chromosomes).map(({chrom,start,end})=>({chrom,start,end})),[{chrom:'chr11',start:1000,end:1010}]);
  assert.equal(locationPreview('CHR11',chromosomes)[0].end,10000);
  assert.deepEqual(locationPreview('chr11:0-10',chromosomes),[]);
  assert.deepEqual(locationPreview('chr11:1-10001',chromosomes),[]);
  assert.equal(locationPreview('TP53',chromosomes),null);
  assert.equal(locationPreview('chrUnknown:1-20',chromosomes),null);
});
test('local coordinate issue shares preview sentinel and known bounds without guessing unknown contigs',()=>{
 for(const query of ['TP53','chrUnknown:1-20','chr11','CHR11:1,001-1,010','chr11:1-1','chr11:10000-10000'])assert.equal(locationPreviewIssue(query,chromosomes),null,query);
 for(const query of ['chr11:0-10','chr11:20-10','CHR11:1-10,001','chr11:9007199254740993-9007199254740994']){assert.deepEqual(locationPreview(query,chromosomes),[],query);assert.deepEqual(locationPreviewIssue(query,chromosomes),{chrom:'chr11',size:10000},query);}
 assert.equal(locationPreviewIssue('chr11:0-10',[]),null,'missing current chromosome metadata must not invent bounds');assert.equal(locationPreview('chr11:0-10',[]),null);
 assert.deepEqual(locationPreview('CHR11:1,001-1,010',chromosomes).map(({chrom,start,end})=>({chrom,start,end})),[{chrom:'chr11',start:1000,end:1010}]);
});
for(const [label,size]of[['missing',undefined],['NaN',NaN]])test(`explicit local interval retains original predicate with ${label} known chromosome size`,()=>{
 const metadata=[{name:'chr11',size}];
 // Original rejection is end>size, not acceptance end<=size. These differ
 // for undefined/NaN. Do not silently invent a new metadata admission policy.
 assert.equal(locationPreviewIssue('chr11:1-10',metadata),null,'no invented known-bound error from a non-finite size');
 assert.deepEqual(locationPreview('chr11:1-10',metadata).map(({chrom,start,end})=>({chrom,start,end})),[{chrom:'chr11',start:0,end:10}],'preserve original explicit-interval sentinel behavior');
});
for(const [label,size]of[['missing',undefined],['NaN',NaN]])test(`zero start remains invalid with ${label} size without manufacturing a numeric bound`,()=>{
 const metadata=[{name:'chr11',size}];assert.deepEqual(locationPreview('chr11:0-10',metadata),[]);assert.deepEqual(locationPreviewIssue('chr11:0-10',metadata),{chrom:'chr11'});assert.equal(Object.hasOwn(locationPreviewIssue('chr11:0-10',metadata),'size'),false);
});

for(const chrom of ['SIMULATED-tiny','chrUn-KI270442.1','sample:segment','sample,alternate'])test('exact known contig name resolves without a chr-prefix assumption: '+chrom,()=>{
 const metadata=[{name:chrom,size:12}];
 assert.deepEqual(locationPreview(chrom+':1-6',metadata)?.map(({chrom,start,end})=>({chrom,start,end})),[{chrom,start:0,end:6}]);
 assert.deepEqual(locationPreview(chrom,metadata)?.map(({chrom,start,end})=>({chrom,start,end})),[{chrom,start:0,end:12}]);
 assert.deepEqual(locationPreview(chrom+':1-13',metadata),[]);
 assert.equal(locationPreview('unknown-contig:1-6',metadata),null);
});
for(const chrom of ['chr1','SIMULATED-tiny'])test('custom preview uses the actual working interval rather than assuming zero origin: '+chrom,()=>{
 const state={genome:'custom',chrom,start:100,sequence:'AACCGGTTAACC'};
 // Even stale/missing assembly metadata cannot change this exact known extent.
 assert.deepEqual(locationPreview(chrom+':101-106',[],state)?.map(({chrom,start,end})=>({chrom,start,end})),[{chrom,start:100,end:106}]);
 assert.deepEqual(locationPreview(chrom,[],state)?.map(({chrom,start,end})=>({chrom,start,end})),[{chrom,start:100,end:112}]);
 assert.deepEqual(locationPreview(chrom+':1-6',[],state),[]);
 assert.deepEqual(locationPreviewIssue(chrom+':1-6',[],state),{chrom,size:112,start:100});
 assert.equal(locationPreview('TP53',[],state),null,'no invented custom gene index');
 assert.equal(locationPreview('other:101-106',[],state),null);
});
