import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

const filename = id => `${createHash('sha256').update(id).digest('hex')}.json`;

/** Legacy data is an immutable baseline; atomic shards supersede it on restart. */
export function createWorkspacePersistence({ directory, getDatabase, beforeWorkspaceSave = () => {}, io = fs }) {
  const shards = path.join(directory, 'workspace-shards');
  const authFile = path.join(directory, 'auth.json');
  let pending = [], writing = false;
  const retryScopes = new Set();

  async function load() {
    await io.mkdir(shards, { recursive: true });
    let database = { users: {}, sessions: {}, workspaces: {} };
    try { database = JSON.parse(await io.readFile(path.join(directory, 'workspaces.json'), 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    try {
      const auth = JSON.parse(await io.readFile(authFile, 'utf8'));
      database.users = auth.users; database.sessions = auth.sessions;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    for (const name of await io.readdir(shards)) {
      if (!/^[a-f0-9]{64}\.json$/.test(name)) continue;
      const workspace = JSON.parse(await io.readFile(path.join(shards, name), 'utf8'));
      if (typeof workspace.id !== 'string' || filename(workspace.id) !== name) throw new Error(`Invalid workspace shard: ${name}`);
      database.workspaces[workspace.id] = workspace;
    }
    return database;
  }

  async function atomicWrite(file, text) {
    // Flush before rename; a failed write leaves the previous committed file intact.
    const handle = await io.open(file + '.tmp', 'w');
    try { await handle.writeFile(text); await handle.sync(); }
    finally { await handle.close(); }
    await io.rename(file + '.tmp', file);
  }

  async function drain() {
    while (pending.length) {
      const captured = pending; pending = [];
      const scopes = new Set([...retryScopes, ...captured.flatMap(entry => entry.scopes)]);
      retryScopes.clear();
      try {
        const database = getDatabase();
        // Capture all data synchronously before any disk I/O; later saves must wait
        // for their own generation even when they mutate the same workspace.
        const writes = [...scopes].map(scope => {
          if (scope === null) return [authFile, JSON.stringify({ users: database.users, sessions: database.sessions })];
          const workspace = database.workspaces[scope];
          if (!workspace) throw new Error(`Cannot persist missing workspace: ${scope}`);
          beforeWorkspaceSave(workspace);
          return [path.join(shards, filename(scope)), JSON.stringify(workspace)];
        });
        for (const [file, text] of writes) await atomicWrite(file, text);
        captured.forEach(entry => entry.resolve());
      } catch (error) {
        scopes.forEach(scope => retryScopes.add(scope));
        captured.forEach(entry => entry.reject(error));
      }
    }
    writing = false;
  }

  function save({ workspaceIds = [], auth = false }) {
    const scopes = [...workspaceIds, ...(auth ? [null] : [])];
    const promise = new Promise((resolve, reject) => pending.push({ scopes, resolve, reject }));
    if (!writing) { writing = true; setImmediate(drain); }
    return promise;
  }
  return { load, save };
}
