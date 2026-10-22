import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

test("UCSC response latency does not serialize spaced requests; identical requests deduplicate", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "biolens-genome-cache-"));
  const oldData = process.env.BIOLENS_DATA;
  const oldFetch = globalThis.fetch;
  process.env.BIOLENS_DATA = directory;
  const starts = [];
  const resolvers = [];
  globalThis.fetch = async () => {
    starts.push(Date.now());
    return new Promise(resolve => resolvers.push(() => resolve({
      ok: true, json: async () => ({ dna: "ACGT" }),
    })));
  };
  let flush=async()=>{};
  try {
    const { ucsc,flushReferenceCacheWrites } = await import("../server/genome.js?launch-spacing-test");flush=flushReferenceCacheWrites;
    const first = ucsc("getData/sequence", { genome: "hg38", chrom: "chr1", start: 0, end: 4 });
    const duplicate = ucsc("getData/sequence", { genome: "hg38", chrom: "chr1", start: 0, end: 4 });
    const second = ucsc("getData/sequence", { genome: "hg38", chrom: "chr1", start: 4, end: 8 });
    // Neither response is released: the second request must launch regardless.
    const deadline = Date.now() + 4000;
    while (starts.length < 2 && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.equal(starts.length, 2, "a slow first response must not block the next launch");
    assert.ok(starts[1] - starts[0] >= 1000, "upstream launches remain rate-spaced");
    resolvers.forEach(resolve => resolve());
    const values = await Promise.all([first, duplicate, second]);
    assert.deepEqual(values, [{ dna: "ACGT" }, { dna: "ACGT" }, { dna: "ACGT" }]);
    await ucsc("getData/sequence", { genome: "hg38", chrom: "chr1", start: 0, end: 4 });
    assert.equal(starts.length, 2, "cached sequence must not reach the upstream API");
  } finally {
    resolvers.forEach(resolve => resolve());
    await flush();
    globalThis.fetch = oldFetch;
    if (oldData === undefined) delete process.env.BIOLENS_DATA;
    else process.env.BIOLENS_DATA = oldData;
    // Only remove this exact, newly-created test directory.
    await fs.rm(directory, { recursive: true, force: true });
  }
});
