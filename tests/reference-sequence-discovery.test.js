import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('UCSC discovery and direct location search retain exact alternate sequence identity', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'biolens-contig-discovery-'));
  const previousData = process.env.BIOLENS_DATA, previousFetch = globalThis.fetch;
  process.env.BIOLENS_DATA = directory;
  const requests = [];
  globalThis.fetch = async url => {
    requests.push(String(url));
    assert.ok(String(url).includes('list/chromosomes'));
    return {ok:true, json:async () => ({chromosomes:{chr1:1000, chr6_GL000250v2_alt:500, chrUn_KI270442v1:300, scaffold_42:200}})};
  };
  try {
    const {chromosomes, search} = await import('../server/genome.js?reference-sequence-discovery');
    const catalog = await chromosomes('hg38');
    assert.equal(catalog.length, 4);
    assert.equal(catalog.find(item => item.name === 'chr6_GL000250v2_alt').category, 'alternate');
    assert.equal(catalog.find(item => item.name === 'scaffold_42').size, 200);
    const result = await search('hg38', 'chr6_GL000250v2_alt:101-150');
    assert.deepEqual(result, [{name:'chr6_GL000250v2_alt',chrom:'chr6_GL000250v2_alt',start:100,end:150,description:'Genomic coordinates',source:'UCSC chromosome metadata'}]);
    assert.equal(requests.length, 1, 'discovery metadata is cached, without downloading DNA');
  } finally {
    globalThis.fetch = previousFetch;
    if (previousData === undefined) delete process.env.BIOLENS_DATA; else process.env.BIOLENS_DATA = previousData;
  }
});
