import test from "node:test";
import assert from "node:assert/strict";
import { applyAction, initialState, replay } from "../shared/model.js";
test("3D scene level and orbit endpoint are validated and replayed", () => {
  const action = { type: "view", payload: { sceneLevel: "chromosome", camera: { position: [5, 8, 25], target: [1, 0, 0] } } };
  const state = applyAction(initialState(), action);
  assert.equal(state.view.sceneLevel, "chromosome");
  assert.deepEqual(replay(initialState(), [action], 1).view.camera, action.payload.camera);
  assert.equal(applyAction(state, { type: "view", payload: { sceneLevel: "sequence", camera: null } }).view.camera, null);
  assert.throws(() => applyAction(state, { type: "view", payload: { sceneLevel: "bad" } }));
  assert.throws(() => applyAction(state, { type: "view", payload: { camera: { position: [Infinity, 0, 1], target: [0, 0, 0] } } }));
});
