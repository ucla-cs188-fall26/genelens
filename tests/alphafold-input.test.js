import test from "node:test";
import assert from "node:assert/strict";
import { buildAlphaFold3, normalizeSequence, safeStructureUrl } from "../shared/alphafold.js";

test("AF3 native export preserves DNA and distinct partner chains", () => {
  const output = buildAlphaFold3({ name: "complex", sequence: ">edited\nacgt\nACGT", seed: 7, partners: [{ type: "protein", sequence: "MPEPTIDE", id: "B" }, { type: "rna", sequence: "ACGU" }] });
  assert.deepEqual(output, { name: "complex", modelSeeds: [7], sequences: [{ dna: { id: "A", sequence: "ACGTACGT" } }, { protein: { id: "B", sequence: "MPEPTIDE" } }, { rna: { id: "C", sequence: "ACGU" } }], dialect: "alphafold3", version: 1 });
});
test("AF3 rejects ambiguous DNA, merged FASTA, invalid seeds and duplicate IDs", () => {
  for (const input of [{ sequence: "ACNT" }, { sequence: ">one\nACGT\n>two\nTGCA" }, { sequence: "ACGT", seed: -1 }, { sequence: "ACGT", partners: [{ type: "dna", sequence: "ACGT", id: "A" }] }, { sequence: "ACGT", type: "ligand" }, { sequence: "" }]) assert.throws(() => buildAlphaFold3(input));
  assert.equal(normalizeSequence(">protein\nMPEPTIDE", "protein"), "MPEPTIDE");
});
test("database download links disallow script and foreign URLs", () => {
  assert.equal(safeStructureUrl("javascript:alert(1)"), null);
  assert.equal(safeStructureUrl("https://example.com/test.cif"), null);
  assert.equal(safeStructureUrl("https://alphafold.ebi.ac.uk/files/test.cif"), "https://alphafold.ebi.ac.uk/files/test.cif");
});
