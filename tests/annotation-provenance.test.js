import test from "node:test";
import assert from "node:assert/strict";
import { guidesMatchWorkspace, motifMatchesWorkspace } from "../src/annotation-provenance.js";
import { reverseComplement } from "../shared/model.js";

const sequence = "ACGTACGTACGTACGTACGTAGG";
const region = { genome: "hg38", chrom: "chr17", start: 100, sequence, reference: sequence, source: "UCSC" };
const guide = { chrom: "chr17", position: 100, sequence: sequence.slice(0, 20), pam: "AGG", strand: "+" };
test("motif annotation requires matching analyzed sequence and locus", () => {
  assert.equal(motifMatchesWorkspace({ sequence }, region, region), true);
  assert.equal(motifMatchesWorkspace({ sequence: "ACGT" }, region, region), false);
  assert.equal(motifMatchesWorkspace({ sequence }, region, { ...region, start: 101 }), false);
  assert.equal(motifMatchesWorkspace({ sequence }, region, { ...region, genome: "hg19" }), false);
});
test("3D guides require exact strand-aware target and PAM provenance", () => {
  assert.equal(guidesMatchWorkspace([guide], region, region), true);
  for (const change of [{ sequence: "T".repeat(20) }, { pam: "CGG" }, { strand: undefined }, { chrom: "chr1" }, { position: 101 }])
    assert.equal(guidesMatchWorkspace([{ ...guide, ...change }], region, region), false);
  assert.equal(guidesMatchWorkspace([guide], region, { ...region, sequence: "T".repeat(23) }), false, "reference snapshot cannot override current edited DNA");
  const remote = { ...region, start: 200, sequence: "C".repeat(23), reference: "C".repeat(23) };
  assert.equal(guidesMatchWorkspace([guide], region, remote), true, "verified reference can be loaded at another locus");
  assert.equal(guidesMatchWorkspace([guide], { ...region, genome: "hg19" }, remote), false);
  const negative = { ...region, sequence: reverseComplement(sequence), reference: reverseComplement(sequence) };
  assert.equal(guidesMatchWorkspace([{ ...guide, strand: "-" }], negative, negative), true);
});
