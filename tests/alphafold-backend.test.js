import { test } from "node:test";
import assert from "node:assert/strict";
import { alphaFoldConfig, lookupAlphaFold, submitAlphaFoldJob, pollAlphaFoldJob } from "../server/alphafold.js";

test("AlphaFold database validates accessions, uses fixed origin and caches results", async () => {
  let calls = 0;
  const fetcher = async (url, options) => {
    calls++;
    assert.equal(url, "https://alphafold.ebi.ac.uk/api/prediction/P04637");
    assert.equal(options.redirect, "error");
    return Response.json([{ entryId: "AF-P04637-F1", uniprotAccession: "P04637" }]);
  };
  await assert.rejects(lookupAlphaFold("https://evil.test", fetcher), /UniProt/);
  await assert.rejects(lookupAlphaFold("ACGTACGT", fetcher), /UniProt/);
  assert.equal((await lookupAlphaFold("p04637", fetcher))[0].entryId, "AF-P04637-F1");
  await lookupAlphaFold("P04637", fetcher);
  assert.equal(calls, 1);
  await assert.rejects(lookupAlphaFold("Q9Y261", async () => Response.json({ unexpected: true })), /unexpected/);
});

test("AF3 adapter consent, server-only credentials, job persistence and bounded validated polling", async () => {
  const oldUrl = process.env.BIOLENS_AF3_URL;
  const oldToken = process.env.BIOLENS_AF3_TOKEN;
  const oldCapabilities = process.env.BIOLENS_AF3_CAPABILITIES;
  try {
    delete process.env.BIOLENS_AF3_URL;
    assert.equal(alphaFoldConfig().configured, false);
    await assert.rejects(submitAlphaFoldJob({}, {}, "u", async () => {}), /consent/);
    await assert.rejects(submitAlphaFoldJob({}, { consent: true }, "u", async () => {}), /configured/);
    process.env.BIOLENS_AF3_URL = "http://evil.test";
    assert.throws(alphaFoldConfig, /HTTPS/);
    process.env.BIOLENS_AF3_URL = "https://secret:password@example.test";
    assert.throws(alphaFoldConfig, /credentials/);
    process.env.BIOLENS_AF3_URL = "http://127.0.0.1:9909/af3";
    process.env.BIOLENS_AF3_TOKEN = "secret-token";
    process.env.BIOLENS_AF3_CAPABILITIES = JSON.stringify({schema:'biolens-af3-provider-capabilities/1',provider:{id:'fixture',name:'Generated fixture'},model:{name:'Fixture model',version:null},modelVersionStatus:'unknown',adapterVersion:'biolens-af3-http-jobs/1',input:{dialect:'alphafold3',versions:[1]},entities:['dna'],limits:{maxChains:1,maxTotalResidues:100,maxResiduesPerChain:{dna:100}},cancellation:{supported:false},declaration:{source:'Generated fixture only',reviewedAt:'2026-10-20T00:00:00.000Z',accessAndLicense:'operator-confirmed'}});
    assert.ok(!JSON.stringify(alphaFoldConfig()).includes("9909"));
    const workspace = { id: "workspace", alphafoldJobs: [] };
    let saves = 0, calls = 0;
    const persist = async () => { saves++; };
    const fetcher = async (url, options) => {
      calls++;
      assert.equal(options.headers.Authorization, "Bearer secret-token");
      assert.equal(options.redirect, "error");
      if (options.method === "POST") {
        assert.equal(workspace.alphafoldJobs[0].status, "submitting");
        assert.equal(saves, 1);
        assert.equal(url, "http://127.0.0.1:9909/af3/jobs");
        assert.equal(JSON.parse(options.body).input.dialect, "alphafold3");
        return Response.json({ id: "job_1", status: "queued" });
      }
      assert.equal(url, "http://127.0.0.1:9909/af3/jobs/job_1");
      return Response.json({ status: "completed", results: { downloadUrl: "https://example.test/results.cif" } });
    };
    const config=alphaFoldConfig();
    const body = { consent: true, providerIdentity:config.providerIdentity,providerContractHash:config.providerContractHash,input: { name: "Example", type: "dna", sequence: "ACGT", seed: 1, partners: [] } };
    const job = await submitAlphaFoldJob(workspace, body, "user", persist, fetcher);
    assert.equal(job.status, "queued");
    assert.match(job.inputHash,/^[a-f0-9]{64}$/);
    assert.deepEqual(job.statusHistory.map(entry=>entry.status),['submitting','queued']);
    assert.equal(saves, 2);
    process.env.BIOLENS_AF3_URL = "http://127.0.0.1:9999";
    await assert.rejects(pollAlphaFoldJob(workspace, job.id, persist, fetcher), /different/);
    process.env.BIOLENS_AF3_URL = "http://127.0.0.1:9909/af3";
    await pollAlphaFoldJob(workspace, job.id, persist, fetcher);
    assert.equal(job.status, "completed");
    await pollAlphaFoldJob(workspace, job.id, persist, fetcher);
    assert.equal(calls, 2);
    assert.equal(saves, 3);
    assert.deepEqual(job.statusHistory.map(entry=>entry.status),['submitting','queued','completed']);
    assert.ok(job.snapshotObservedAt>=job.createdAt);
    await assert.rejects(pollAlphaFoldJob(workspace, "missing", persist), /not found/);
    const failed = await submitAlphaFoldJob(workspace, body, "user", persist, async () => Response.json({ id: "../path", status: "queued" }));
    assert.equal(failed.status, "failed");
    assert.match(failed.error, /invalid job identifier/);
    const invalid = await submitAlphaFoldJob(workspace, body, "user", persist, async () => Response.json({ id: "ok", status: "invented" }));
    assert.equal(invalid.status, "failed");
    const large = await submitAlphaFoldJob(workspace, body, "user", persist, async () => new Response(' '.repeat(2_000_001)));
    assert.match(large.error, /too large/);
    assert.ok(!JSON.stringify(workspace).includes("secret-token"));
  } finally {
    if (oldUrl === undefined) delete process.env.BIOLENS_AF3_URL; else process.env.BIOLENS_AF3_URL = oldUrl;
    if (oldToken === undefined) delete process.env.BIOLENS_AF3_TOKEN; else process.env.BIOLENS_AF3_TOKEN = oldToken;
    if (oldCapabilities === undefined) delete process.env.BIOLENS_AF3_CAPABILITIES; else process.env.BIOLENS_AF3_CAPABILITIES = oldCapabilities;
  }
});
