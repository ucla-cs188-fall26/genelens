import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {demonstration,validateDemonstrationFixture} from '../server/genome.js';
test('verified bundled HBB loads without network and preserves exact source transcript and signal',async()=>{
 const previous=globalThis.fetch;globalThis.fetch=()=>{throw new Error('Network must not be used');};
 try{
  const data=await demonstration();assert.equal(data.source,'UCSC');assert.equal(data.genome,'hg38');assert.equal(data.chrom,'chr11');
  assert.equal(data.sequence.length,1800);assert.equal(data.end-data.start,data.sequence.length);
  const gene=data.tracks[0].features.find(feature=>feature.name==='HBB');assert.equal(gene.details.name,'NM_000518.5');assert.equal(gene.strand,'-');assert.equal(gene.details.exonCount,3);
  assert.equal(data.tracks[1].features.length,1800);assert.equal(data.tracks[1].completeness.complete,true);assert.equal(data.representation,'Schematic');
  data.tracks.length=0;assert.equal((await demonstration()).tracks.length,2,'callers cannot mutate the cached reference');
 }finally{globalThis.fetch=previous;}
});
test('demonstration validation rejects altered source content',async()=>{
 const fixture=JSON.parse(await fs.readFile(new URL('../problems/spec2/fixtures/hbb-hg38-ucsc.json',import.meta.url),'utf8'));
 assert.equal(validateDemonstrationFixture(fixture),fixture);fixture.sequenceResponse.dna='A'+fixture.sequenceResponse.dna.slice(1);
 assert.throws(()=>validateDemonstrationFixture(fixture),/checksum/);
});
