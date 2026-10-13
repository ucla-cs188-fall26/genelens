import test from 'node:test';
import assert from 'node:assert/strict';
import {atlasGeneDensity} from '../shared/atlas-gene-density.js';

test('atlas short-gene summaries retain bin versus source interval and union overlapping spans',()=>{
 const result=atlasGeneDensity({genome:'hg38',chrom:'chr1',size:10000000,source:'UCSC',track:{id:'genes'},genes:[{name:'SHORT',start:4000000,end:4010000,strand:'+'},{name:'OVERLAP',start:4005000,end:4015000,strand:'-'}]},128);
 assert.equal(result.length,1);const summary=result[0];
 assert.equal(summary.kind,'Gene density summary');assert.equal(summary.start,3984375);assert.equal(summary.end,4062500);
 assert.equal(summary.geneCount,2);assert.equal(summary.coverage,15000/78125);
 assert.deepEqual(summary.details.aggregation.displayedMembers.map(gene=>[gene.name,gene.start,gene.end]),[['SHORT',4000000,4010000],['OVERLAP',4005000,4015000]]);
 assert.equal(summary.details.aggregation.membersIncomplete,false);
 assert.match(summary.description,/not an individual gene interval/);
});
test('provider bins preserve broader observed evidence and disclose incomplete named membership',()=>{
 const overview={genome:'hg38',chrom:'chr1',size:100,genes:[{name:'A',start:10,end:20}],bins:[{start:0,end:50,geneCount:4,coverage:.5},{start:50,end:100,geneCount:0,coverage:0}],truncated:true,warnings:['Named regions capped']};
 const [summary]=atlasGeneDensity(overview);
 assert.equal(summary.geneCount,4);assert.equal(summary.coverage,.5);assert.equal(summary.details.aggregation.displayedMemberCount,1);
 assert.equal(summary.details.aggregation.membersIncomplete,true);assert.equal(summary.details.aggregation.source,'provider overview bins');
 assert.match(summary.description,/unobserved regions are unknown/);assert.deepEqual(summary.details.warnings,overview.warnings);
 const malformed=atlasGeneDensity({...overview,bins:[{start:0,end:101,geneCount:4,coverage:.5}]},10);
 assert.equal(malformed[0].details.aggregation.source,'displayed named gene spans');assert.equal(malformed[0].geneCount,1);
 assert.deepEqual(atlasGeneDensity({...overview,genes:[],bins:[]}),[]);
});
