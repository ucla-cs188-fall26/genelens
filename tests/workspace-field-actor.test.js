import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';

function fixture() {
  const values = new Map();
  const storage = {getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)};
  const store = createWorkspaceFieldStore({storage: () => storage, requireActor: true});
  return {store, values, storage};
}

test('same workspace email and scientific inputs stay with their verified actor', () => {
  const {store, storage} = fixture();
  store.activateActor('A');
  store.set(store.acquire('shared', 'alphafold', 'email', ''), 'private-A@example.test');
  store.set(store.acquire('shared', 'optimization', 'input', '{}'), '{"sequence":"ACGT"}');
  store.activateActor('B');
  assert.equal(store.value(store.acquire('shared', 'alphafold', 'email', '')), '');
  assert.equal(store.value(store.acquire('shared', 'optimization', 'input', '{}')), '{}');
  store.set(store.acquire('shared', 'alphafold', 'email', ''), 'private-B@example.test');
  store.activateActor('A');
  assert.equal(store.value(store.acquire('shared', 'alphafold', 'email', '')), 'private-A@example.test');
  const reloaded = createWorkspaceFieldStore({storage: () => storage, requireActor: true});
  reloaded.activateActor('B');
  assert.equal(reloaded.value(reloaded.acquire('shared', 'alphafold', 'email', '')), 'private-B@example.test');
});

test('pending authentication retires setters and subscriptions including actor ABA', () => {
  const {store, values} = fixture();
  store.activateActor('A');
  const old = store.acquire('shared', 'alphafold', 'email', '');
  store.set(old, 'original');
  let calls = 0;
  store.subscribe(old, () => calls++);
  store.activateActor(null);
  assert.equal(store.value(old), undefined, 'retired reads cannot disclose the previous actor');
  const before = new Map(values);
  store.set(old, 'late pending write');
  assert.deepEqual(values, before);
  store.activateActor('B');
  store.activateActor('A');
  const current = store.acquire('shared', 'alphafold', 'email', '');
  let currentCalls = 0;
  store.subscribe(current, () => currentCalls++);
  store.set(old, 'late ABA write');
  assert.equal(store.value(current), 'original');
  assert.equal(calls, 0);
  assert.equal(currentCalls, 0);
  store.set(current, 'current');
  assert.equal(currentCalls, 1);
});

test('ambiguous legacy bytes are quarantined, never adopted or rewritten', () => {
  const {store, values} = fixture();
  const legacyKey = 'biolens:tool-draft:v1:' + JSON.stringify(['shared', 'alphafold', 'email']);
  const original = '{"version":1,"value":"legacy-private@example.test","unknown":{"keep":true}}';
  values.set(legacyKey, original);
  store.activateActor('A');
  const entry = store.acquire('shared', 'alphafold', 'email', '');
  assert.equal(store.value(entry), '');
  assert.equal(values.get(legacyKey), original);
  assert.equal(store.status('shared').state, 'legacy-quarantined');
  assert.doesNotMatch(JSON.stringify(store.status('shared')), /legacy-private/);
  store.set(entry, 'new-account-owned@example.test');
  assert.equal(values.get(legacyKey), original);
  store.activateActor('B');
  assert.equal(store.value(store.acquire('shared', 'alphafold', 'email', '')), '');
  assert.equal(values.get(legacyKey), original);
});

test('unverified fields do not persist and cannot become verified actor drafts', () => {
  const {store, values} = fixture();
  const unowned = store.acquire('shared', 'alphafold', 'email', '');
  store.set(unowned, 'unverified private draft');
  assert.equal(values.size, 0);
  store.activateActor('A');
  assert.equal(store.value(store.acquire('shared', 'alphafold', 'email', '')), '');
  store.set(unowned, 'late unverified write');
  assert.equal(store.value(store.acquire('shared', 'alphafold', 'email', '')), '');
});
