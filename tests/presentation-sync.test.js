import { test } from 'node:test';
import assert from 'node:assert/strict';
import { viewAcknowledged } from '../shared/presentation-sync.js';
test('old view acknowledgements cannot overwrite newer comparison cards or layout', () => {
  const old = { center: 100, span: 72, rotation: 0, pinnedCards: [{ key: 'a' }], dockOpen: false };
  assert.equal(viewAcknowledged({ ...old, pinnedCards: [...old.pinnedCards, { key: 'b' }] }, old), false);
  assert.equal(viewAcknowledged({ ...old, dockOpen: true }, old), false);
  assert.equal(viewAcknowledged({ ...old, camera: { position: [1, 2, 3] } }, old), false);
  assert.equal(viewAcknowledged(old, structuredClone(old)), true);
  assert.equal(viewAcknowledged({ camera: { position: [1, 2, 3], target: [0, 0, 0] } }, { camera: { target: [0, 0, 0], position: [1, 2, 3] } }), true);
});
