import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

// Only fixed public-reference reads; never user DNA or job submissions. A fresh
// cache prevents previous bundled or local responses from masquerading as live.
const cacheRoot=await mkdtemp(path.join(tmpdir(),'biolens-live-ucsc-'));
process.env.BIOLENS_DATA=cacheRoot;
const {catalog,trackSchema,trackData,region,stats}=await import('../../server/genome.js');
const genome='hg38',chrom='chr11',start=5225367,end=5227167;
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const startedAt=new Date().toISOString();
const definitions=await catalog(genome);
const checks=[];
const selected=[['ncbiRefSeqCurated','genes'],['phastCons100way','conservation']];
if(process.argv.includes('--acetylation'))selected.push(['ENCFF658XKZ','signal']);
for(const [id,kind] of selected){
  const definition=definitions.find(row=>row.id===id);
  assert.ok(definition,`${id} present in live assembly catalog`);
  assert.equal(definition.compatibility.state,'available');
  const schema=await trackSchema(genome,id);
  const data=await trackData(genome,chrom,start,end,id,kind);
  assert.equal(data.status,'ready');assert.equal(data.completeness.complete,true);
  assert.ok(data.features.length>0);
  assert.ok(data.features.every(row=>Number.isSafeInteger(row.start)&&Number.isSafeInteger(row.end)&&row.end>row.start&&row.start<end&&row.end>start));
  if(kind==='genes')assert.ok(data.features.some(row=>row.name==='HBB'));
  checks.push({id,description:definition.description,renderer:definition.compatibility.renderer,schemaSha256:hash(schema.schema),
    status:data.status,count:data.features.length,completeness:data.completeness,
    sourceVersion:data.sourceVersion,fetchedAt:data.fetchedAt,normalizedSha256:hash(data.features),
    units:data.units,sample:data.sample,records:data.features.slice(0,2)});
}
const sequence=await region({genome,chrom,start,end,tracks:false});
assert.equal(sequence.sequence.length,end-start);assert.match(sequence.sequence,/^[ACGTN]+$/);
assert.ok(stats.upstream>=3+selected.length*2,'fresh provider requests, not bundled fallback');
console.log(JSON.stringify({schema:'biolens-live-ucsc-smoke/1',startedAt,completedAt:new Date().toISOString(),
  request:{genome,chrom,start,end},catalogCount:definitions.length,checks,stats,
  sequence:{length:sequence.sequence.length,sha256:hash(sequence.sequence)},cacheRoot,
  limitations:'Selected public tracks at one reference locus only; not all hub schemas, tissues, modification assays, provider uptime, or clinical validation. Descriptions are source labels; missing structured sample/units stay unknown.'},null,2));
