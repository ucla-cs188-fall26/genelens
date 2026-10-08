import test from "node:test";
import assert from "node:assert/strict";
import { applyAction, initialState, replay } from "../shared/model.js";

const payload = () => ({ color: "#f6bd60", label: "Interesting fold", points: [[0.123, 0.456], [0.24, 0.52]], anchor: { genome: "hg38", chrom: "chr17", sceneLevel: "sequence", center: 7668550, span: 300 } });
test("freeform annotations persist normalized nonsnapping ink and replay deterministically", () => {
  const event = { id: "ink-1", userId: "u-1", type: "freeformAnnotation", payload: payload() };
  const state = applyAction(initialState(), event);
  assert.equal(state.freeformAnnotations[0].points[0][0], 0.123);
  assert.equal(state.freeformAnnotations[0].author, "u-1");
  assert.deepEqual(replay(initialState(), [event]), state);
  event.payload.points[0][0] = 0.9;
  assert.equal(state.freeformAnnotations[0].points[0][0], 0.123);
  assert.equal(applyAction(state, { type: "removeFreeformAnnotation", payload: { id: "ink-1" } }).freeformAnnotations.length, 0);
});
test("freeform annotations validate bounds, shape, labels, anchors and storage limits", () => {
  for (const change of [ { points: undefined }, { points: [[0, 0]] }, { points: Array(1025).fill([0, 0]) }, { points: [[NaN, 0], [1, 1]] }, { points: [[0, 0], [1.1, 0]] }, { points: [[0, 0, 1], [1, 1]] }, { label: "x".repeat(201) }, { label: 7 }, { color: "red" }, { anchor: null }, { anchor: { ...payload().anchor, span: Infinity } }, { anchor: { ...payload().anchor, sceneLevel: "bad" } } ]) {
    assert.throws(() => applyAction(initialState(), { type: "freeformAnnotation", payload: { ...payload(), ...change } }));
  }
  const full = { ...initialState(), freeformAnnotations: Array(200).fill({}) };
  assert.throws(() => applyAction(full, { type: "freeformAnnotation", payload: payload() }), /Maximum 200/);
  const legacy = initialState(); delete legacy.freeformAnnotations;
  assert.equal(applyAction(legacy, { id: "legacy-ink", type: "freeformAnnotation", payload: payload() }).freeformAnnotations.length, 1);
});
