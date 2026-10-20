import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {testAF3Capabilities} from './helpers/alphafold-provider-fixture.js';

test("AlphaFold routes enforce workspace membership and retain jobs after restart", {timeout:30000}, async () => {
  let submissions = 0;
  const adapter = http.createServer(async (req, res) => {
    assert.equal(req.headers.authorization, "Bearer adapter-test-secret");
    res.setHeader("Content-Type", "application/json");
    if (req.method === "POST") {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      assert.equal(JSON.parse(raw).input.sequences[0].dna.sequence, "ACGT");
      submissions++;
      res.end(JSON.stringify({ id: "remote-1", status: "queued" }));
    } else res.end(JSON.stringify({ status: "completed", results: { score: 0.7 } }));
  });
  adapter.listen(0, "127.0.0.1");
  await once(adapter, "listening");
  const dir = await mkdtemp(path.join(os.tmpdir(), "biolens-af3-"));
  const port = 4400 + Math.floor(Math.random() * 1000);
  const base = `http://127.0.0.1:${port}/api`;
  let child;
  const cookies = {};
  const request = async (who, route, body) => {
    const response = await fetch(base + route, { method: body === undefined ? "GET" : "POST", headers: { ...(cookies[who] ? { Cookie: cookies[who] } : {}), "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (response.headers.get("set-cookie")) cookies[who] = response.headers.get("set-cookie").split(";")[0];
    return { status: response.status, body: await response.json() };
  };
  const start = async () => {
    child = spawn(process.execPath, ["server/index.js"], { env: { ...process.env, PORT: String(port), BIOLENS_DATA: dir, BIOLENS_AF3_URL: `http://127.0.0.1:${adapter.address().port}`, BIOLENS_AF3_TOKEN: "adapter-test-secret", BIOLENS_AF3_CAPABILITIES:JSON.stringify(testAF3Capabilities()) }, stdio: "pipe" });
    let logs = "";
    child.stderr.on("data", chunk => logs += chunk);
    for (let n = 0; n < 100; n++) {
      if(child.exitCode!==null||child.signalCode!==null)throw new Error('Test server exited during startup: '+logs);
      try { if ((await fetch(base + "/health",{signal:AbortSignal.timeout(500)})).ok) return; } catch {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error("Server startup failed: " + logs);
  };
  const stop = async () => {
    if (!child) return;
    if(child.exitCode!==null||child.signalCode!==null){child=null;return;}
    const exited = once(child, "exit");
    child.kill();
    await exited;
    child = null;
  };
  try {
    await start();
    assert.equal((await request("a", "/alphafold/config")).status, 401);
    await request("a", "/auth/guest", {});
    await request("b", "/auth/guest", {});
    const config=(await request("a", "/alphafold/config")).body;
    assert.equal(config.configured, true);assert.equal(config.submissionReady,true);
    const expectedContract={providerIdentity:config.providerIdentity,providerContractHash:config.providerContractHash};
    const workspace = (await request("a", "/workspaces", { name: "AF3 permission test" })).body;
    const route = "/workspaces/" + workspace.id + "/alphafold/jobs";
    assert.equal((await request("b", route)).status, 404);
    const similarity = "/workspaces/" + workspace.id + "/alphafold/similarity";
    assert.equal((await request("b", similarity)).status, 404);
    assert.deepEqual((await request("a", similarity)).body, []);
    assert.equal((await request("a", similarity, { sequence: "MPEPTIDE", email: "test@example.test" })).status, 400);
    assert.equal((await request("b", similarity, { sequence: "MPEPTIDE", email: "test@example.test", consent: true })).status, 404);
    assert.equal((await request("b", similarity + "/missing")).status, 404);
    const input = { name: "DNA structure", type: "dna", sequence: "ACGT", seed: 1, partners: [] };
    assert.equal((await request("a", route, { input,...expectedContract })).status, 400);
    assert.equal((await request("b", route, { input, consent: true,...expectedContract })).status, 404);
    const submitted = await request("a", route, { input, consent: true,...expectedContract });
    assert.equal(submitted.status, 202);
    assert.equal(submitted.body.status, "queued");
    const jobId = submitted.body.id;
    assert.equal((await request("b", route + "/" + jobId)).status, 404);
    assert.equal((await request("b", route + "/" + jobId + '/cancel',{})).status,404);
    assert.equal((await request("a", route + "/" + jobId + '/cancel',{})).status,409);
    assert.equal((await request("b", `/workspaces/${workspace.id}/models/missing/cancel`,{})).status,404);
    assert.equal((await request("a", `/workspaces/${workspace.id}/models/missing/cancel`,{})).status,404);
    await stop();
    await start();
    const saved = (await request("a", route)).body;
    assert.equal(saved.length, 1);
    assert.equal(saved[0].id, jobId);
    assert.equal(saved[0].providerContract.providerContractHash,expectedContract.providerContractHash);
    const polled = (await request("a", route + "/" + jobId)).body;
    assert.equal(polled.status, "completed");
    assert.equal(polled.results.score, 0.7);
    assert.equal(submissions, 1);
    assert.equal((await request("a", "/alphafold/database/not-a-uniprot-id")).status, 400);
  } finally {
    await stop();
    await new Promise(resolve => adapter.close(resolve));
  }
});
