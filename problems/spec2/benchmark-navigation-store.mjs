// Read an existing legacy snapshot; write benchmarks ONLY into a fresh temp directory.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { createWorkspacePersistence } from '../../server/workspace-persistence.js';
import { indexWorkspaceHistory } from '../../server/store.js';

const source = path.resolve(process.argv[2] || 'data/workspaces.json');
const raw = await fs.readFile(source, 'utf8');
const database = JSON.parse(raw);
const entries = Object.entries(database.workspaces);
const [id, workspace] = entries.sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))[0] || [];
if (!workspace) throw new Error('The supplied snapshot has no workspaces.');
const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'biolens-navigation-save-benchmark-'));
const store = createWorkspacePersistence({ directory, getDatabase: () => database, beforeWorkspaceSave: indexWorkspaceHistory });
await store.load();
const fullSerializationMs = [], scopedDurableSaveMs = [];
for (let i = 0; i < 3; i++) {
  let started = performance.now();
  JSON.stringify(database);
  fullSerializationMs.push(performance.now() - started);
  started = performance.now();
  await store.save({ workspaceIds: [id] });
  scopedDurableSaveMs.push(performance.now() - started);
}
console.log(JSON.stringify({
  measuredAt: new Date().toISOString(), snapshotBytes: Buffer.byteLength(raw),
  workspaceCount: entries.length, activeWorkspaceBytes: Buffer.byteLength(JSON.stringify(workspace)),
  fullSerializationMs, scopedDurableSaveMs,
  limitation: 'One local snapshot and its most recently updated workspace; full serialization excludes disk I/O, scoped saves include flushed writes. Not an end-to-end browser latency measurement.',
  temporaryOutput: directory,
}, null, 2));
