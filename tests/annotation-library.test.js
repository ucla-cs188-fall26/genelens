import test from "node:test";
import assert from "node:assert/strict";
import { initialState, applyAction } from "../shared/model.js";
const load = (state, chrom, sequence = "ACGT") => applyAction(state, { type: "load", payload: { genome: "hg38", chrom, start: 10, sequence, tracks: [], source: "test" } });
test("navigation retains annotations and restores only identical DNA at the same locus", () => {
  let state = load(initialState(), "chr11");
  state = applyAction(state, { id: "saved-note", type: "annotation", payload: { start: 0, end: 2, label: "Keep this", color: "#66dfb1" } });
  state = load(state, "chr17");
  assert.equal(state.annotations.length, 0);
  assert.equal(state.annotationLibrary[0].annotations[0].label, "Keep this");
  state = load(state, "chr11", "AAAA");
  assert.equal(state.annotations.length, 0);
  state = load(state, "chr11");
  assert.equal(state.annotations[0].label, "Keep this");
  state = applyAction(state, { type: "removeAnnotation", payload: { id: "saved-note" } });
  state = load(state, "chr17");
  state = load(state, "chr11");
  assert.equal(state.annotations.length, 0, "a removed annotation must not be resurrected from a saved region");
});
test("gene view is validated and resets when opening a new sequence", () => {
  let state = applyAction(initialState(), { type: "view", payload: { geneView: true } });
  assert.equal(state.view.geneView, true);
  assert.throws(() => applyAction(state, { type: "view", payload: { geneView: "yes" } }));
  state = load(state, "chr11");
  assert.equal(state.view.geneView, false);
});
