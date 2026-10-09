import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createWorkspacePersistence } from '../server/workspace-persistence.js';

async function fixture(io = fs) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'biolens-shards-'));
  const database = { users: { alice: { id: 'alice' } }, sessions: { token: { userId: 'alice' } }, workspaces: { a: { id: 'a', revision: 0 }, b: { id: 'b', revision: 0 } } };
  const legacy = JSON.stringify(database);
  await fs.writeFile(path.join(directory, 'workspaces.json'), legacy);
  const store = createWorkspacePersistence({ directory, getDatabase: () => database, io });
  await store.load();
  return { directory, database, legacy, ...store };
}

test('scoped workspace save preserves legacy data and never serializes unrelated workspace', async () => {
  const f = await fixture();
  f.database.workspaces.a.revision = 7;
  f.database.workspaces.b.toJSON = () => { throw new Error('Unrelated workspace serialized'); };
  await f.save({ workspaceIds: ['a'] });
  assert.equal(await fs.readFile(path.join(f.directory, 'workspaces.json'), 'utf8'), f.legacy);
  const reopened = await createWorkspacePersistence({ directory: f.directory }).load();
  assert.equal(reopened.workspaces.a.revision, 7);
  assert.equal(reopened.workspaces.b.revision, 0);
  assert.deepEqual(reopened.users, f.database.users);
});

test('auth overlays preserve added users, removed sessions and workspace shards across restart', async () => {
  const f = await fixture();
  f.database.users.bob = { id: 'bob' }; delete f.database.sessions.token;
  await f.save({ auth: true });
  f.database.workspaces.c = { id: 'c', revision: 1 };
  await f.save({ workspaceIds: ['c'] });
  const reopened = await createWorkspacePersistence({ directory: f.directory }).load();
  assert.deepEqual(reopened.users, f.database.users);
  assert.deepEqual(reopened.sessions, {});
  assert.deepEqual(Object.keys(reopened.workspaces).sort(), ['a', 'b', 'c']);
});

test('failed atomic rename rejects save, preserves committed state and retries dirty scope', async () => {
  let fail = false;
  const f = await fixture({ ...fs, rename: async (...args) => { if (fail) throw new Error('Disk unavailable'); return fs.rename(...args); } });
  await f.save({ workspaceIds: ['a'] });
  f.database.workspaces.a.revision = 2; fail = true;
  await assert.rejects(f.save({ workspaceIds: ['a'] }), /Disk unavailable/);
  assert.equal((await f.load()).workspaces.a.revision, 0);
  fail = false; await f.save({ auth: true });
  assert.equal((await f.load()).workspaces.a.revision, 2);
});

test('mutations during persistence wait for a new captured generation', async () => {
  const writes = []; let hold = true;
  const f = await fixture({ ...fs, rename: async (...args) => {
    if (hold) await new Promise(resolve => writes.push(resolve));
    return fs.rename(...args);
  } });
  f.database.workspaces.a.revision = 1;
  const first = f.save({ workspaceIds: ['a'] });
  while (!writes.length) await new Promise(resolve => setTimeout(resolve, 5));
  f.database.workspaces.a.revision = 2;
  let acknowledged = false;
  const second = f.save({ workspaceIds: ['a'] }).then(() => { acknowledged = true; });
  writes.shift()(); await first;
  assert.equal(acknowledged, false);
  assert.equal((await f.load()).workspaces.a.revision, 1);
  while (!writes.length) await new Promise(resolve => setTimeout(resolve, 5));
  hold = false; writes.shift()(); await second;
  assert.equal((await f.load()).workspaces.a.revision, 2);
});

test('serialization failures reject and no-argument saves cannot silently lose data', async () => {
  const f = await fixture();
  f.database.workspaces.a.toJSON = () => { throw new Error('Cannot serialize'); };
  await assert.rejects(f.save({ workspaceIds: ['a'] }), /Cannot serialize/);
  assert.throws(() => f.save(), TypeError);
  delete f.database.workspaces.a.toJSON;
  await f.save({});
  assert.equal((await f.load()).workspaces.a.revision, 0);
});
