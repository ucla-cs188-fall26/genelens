import test from "node:test";
import assert from "node:assert/strict";
import {summarizeChromosomeGenes} from "../server/genome.js";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

test("chromosome overview counts named gene spans and unions coverage without double-counting transcripts",()=>{
  const summary=summarizeChromosomeGenes([
    {name2:"A",txStart:0,txEnd:20,strand:"+"},
    {name2:"A",txStart:5,txEnd:30,strand:"+"},
    {name2:"B",txStart:20,txEnd:40,strand:"-"},
    {name2:"Outside",txStart:110,txEnd:130},
    {name2:"Invalid",txStart:"bad",txEnd:30},
  ],100,2);
  assert.equal(summary.geneCount,2);
  assert.deepEqual(summary.bins,[{start:0,end:50,geneCount:2,coverage:.8},{start:50,end:100,geneCount:0,coverage:0}]);
  assert.equal(summary.genes.find(gene=>gene.name==="A").end,30);
});

test("chromosome overview output stays bounded and preserves terminal coordinates",()=>{
  const raw=Array.from({length:1000},(_,index)=>({name2:"Gene"+index,txStart:index*100,txEnd:index*100+50}));
  const summary=summarizeChromosomeGenes(raw,100001);
  assert.equal(summary.bins.length,128);
  assert.equal(summary.bins.at(-1).end,100001);
  assert.equal(summary.genes.length,1000);
  assert.ok(summary.representativeLabels.length<=32);
  assert.equal(summary.geneCount,1000);
  assert.ok(summary.bins.every(bin=>bin.coverage>=0&&bin.coverage<=1));
});

test("gene intervals retain representative exon metadata and disclose the named-region cap",()=>{
  const raw=Array.from({length:4100},(_,index)=>({name2:"G"+index,txStart:index*10,txEnd:index*10+8,strand:"+",exonStarts:`${index*10},`,exonEnds:`${index*10+8},`,exonCount:1}));
  const result=summarizeChromosomeGenes(raw,50000);
  assert.equal(result.genes.length,4000);
  assert.equal(result.genesTruncated,true);
  assert.equal(result.geneCount,4100);
  assert.equal(result.genes[0].details.exonStarts,"0,");
  assert.equal(result.genes[0].details.exonCount,1);
});

test("chromosome overview fetches bounded annotation only, caches upstream data, and exposes partial results",async()=>{
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),"biolens-chromosome-overview-"));
  const previousData=process.env.BIOLENS_DATA,previousFetch=globalThis.fetch;
  process.env.BIOLENS_DATA=directory;
  const requests=[];
  globalThis.fetch=async url=>{
    requests.push(String(url));
    const value=String(url).includes("list/chromosomes")?{chromosomes:{chr17:100000}}:
      String(url).includes("list/tracks")?{hg38:{ncbiRefSeqCurated:{shortLabel:"RefSeq",longLabel:"RefSeq curated genes",type:"genePred"}}}:
      {ncbiRefSeqCurated:[{name2:"TEST",txStart:100,txEnd:1000,strand:"+"}],maxItemsLimit:true};
    return {ok:true,json:async()=>value};
  };
  try{
    const {chromosomeOverview}=await import("../server/genome.js?chromosome-overview-test");
    const result=await chromosomeOverview("hg38","chr17");
    assert.equal(result.truncated,true);
    assert.equal(result.bins.length,128);
    assert.equal(result.genes[0].name,"TEST");
    assert.match(result.warnings[0],/Partial annotation/);
    assert.equal(result.track.id,"ncbiRefSeqCurated");
    assert.equal(result.sourceCompleteness.complete,false);assert.equal(result.sourceCompleteness.providerLimitReached,true);assert.equal(result.sourceCompleteness.returned,1);assert.equal(result.displayCompleteness.complete,true);assert.equal(result.sourceVersion,null);assert.equal(result.versionStatus,"unverified");
    assert.ok(requests.some(url=>url.includes("maxItemsOutput=20000")));
    assert.ok(requests.every(url=>!url.includes("getData/sequence")),"overview must not download chromosome DNA");
    const count=requests.length;
    await chromosomeOverview("hg38","chr17");
    assert.equal(requests.length,count,"repeat overview should reuse upstream metadata and annotation cache");
    await assert.rejects(()=>chromosomeOverview("hg38","chrMissing"),/Chromosome not found/);
  }finally{
    globalThis.fetch=previousFetch;
    if(previousData===undefined)delete process.env.BIOLENS_DATA;else process.env.BIOLENS_DATA=previousData;
    await fs.rm(directory,{recursive:true,force:true});
  }
});
