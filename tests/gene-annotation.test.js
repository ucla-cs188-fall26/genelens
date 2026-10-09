import test from "node:test";
import assert from "node:assert/strict";
import {geneExons,geneWindowContext} from "../shared/gene-annotation.js";

test("genePred exons stay absolute and retain exon detail at a 72bp window",()=>{
  const gene={start:1000,end:5000,details:{txStart:1000,txEnd:5000,exonStarts:"1000,2000,4900,",exonEnds:"1100,2200,5000,"}};
  assert.deepEqual(geneExons(gene),[{start:1000,end:1100},{start:2000,end:2200},{start:4900,end:5000}]);
  assert.match(geneWindowContext(gene,2010,2082),/exon/);
  assert.match(geneWindowContext(gene,3000,3072),/intron interval/);
  assert.match(geneWindowContext(gene,6000,6072),/outside representative/);
});

test("BED block offsets are relative and missing exon data is not invented",()=>{
  const gene={start:100,end:500,details:{chromStart:100,blockStarts:[0,250],blockSizes:[50,100]}};
  assert.deepEqual(geneExons(gene),[{start:100,end:150},{start:350,end:450}]);
  assert.deepEqual(geneExons({start:0,end:100,details:{blockStarts:"0,bad,",blockSizes:"-2,5,"}}),[]);
  assert.match(geneWindowContext({start:0,end:100},0,72),/boundaries only/);
});
test('mapped exons split around inserted project sequence without inventing annotation',()=>{
 const gene={start:100,end:230,details:{txStart:100,txEnd:200,exonStarts:'100,',exonEnds:'200,'},mappedSegments:[{start:100,end:150,referenceStart:100,referenceEnd:150},{start:180,end:230,referenceStart:150,referenceEnd:200}]};
 assert.deepEqual(geneExons(gene).map(exon=>[exon.start,exon.end]),[[100,150],[180,230]]);
 assert.match(geneWindowContext(gene,155,175),/no source annotation/);
});
