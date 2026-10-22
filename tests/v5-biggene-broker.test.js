import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {geneExons} from '../shared/gene-annotation.js';
import {transcriptModel} from '../shared/automatic-analysis.js';

test('actual broker passes declared bigGenePred type into normalization without losing raw source fields',async()=>{
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-biggene-'));
  const previousData=process.env.BIOLENS_DATA,previousFetch=globalThis.fetch,calls=[];
  const raw={chrom:'chrS',chromStart:100,chromEnd:120,name:'SIMULATED-TX',name2:'Synthetic',strand:'-',thickStart:102,thickEnd:117,blockCount:2,blockSizes:[6,8],chromStarts:[0,12],exonFrames:[2,0],cdsStartStat:'cmpl',cdsEndStat:'cmpl',type:'protein_coding',customOriginalField:'retained exactly'};
  const before=structuredClone(raw);process.env.BIOLENS_DATA=directory;
  globalThis.fetch=async url=>{
    const target=String(url);calls.push(target);
    const body=target.includes('list/chromosomes')?{chromosomes:{chrS:200}}:
      target.includes('list/tracks')?{hg38:{model:{type:'bigGenePred',shortLabel:'Synthetic model'}}}:
      target.includes('getData/track')?{model:[raw],dataTime:'SIMULATED-source-version'}:null;
    assert.ok(body,'No unplanned provider operation: '+target);
    return {ok:true,json:async()=>body};
  };
  let flush=async()=>{};
  try{
    const {trackData,flushReferenceCacheWrites}=await import('../server/genome.js?biggene-normalization-test');flush=flushReferenceCacheWrites;
    const result=await trackData('hg38','chrS',100,120,'model');
    assert.equal(result.features.length,1);const feature=result.features[0];
    assert.deepEqual(geneExons(feature),[{start:100,end:106},{start:112,end:120}]);
    assert.equal(transcriptModel(feature).format,'bigGenePred');assert.equal(transcriptModel(feature).status,'ready');
    assert.deepEqual(transcriptModel(feature).exonFrames,[2,0]);
    assert.deepEqual(feature.details,before);assert.deepEqual(raw,before);
    assert.equal(feature.provenance.sourceVersion,'SIMULATED-source-version');
    assert.ok(calls.every(url=>url.includes('list/tracks')||url.includes('list/chromosomes')||url.includes('getData/track')));
  }finally{
    await flush();
    globalThis.fetch=previousFetch;
    if(previousData===undefined)delete process.env.BIOLENS_DATA;else process.env.BIOLENS_DATA=previousData;
    await fs.rm(directory,{recursive:true,force:true});
  }
});
