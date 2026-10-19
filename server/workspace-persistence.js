import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

const filename = id => `${createHash('sha256').update(id).digest('hex')}.json`;
function freezeDetached(value,seen=new WeakSet()){
  if(value&&typeof value==='object'&&!seen.has(value)){seen.add(value);Object.freeze(value);for(const child of Object.values(value))freezeDetached(child,seen);}
  return value;
}
function authSnapshot(value){
  const record=entry=>!!entry&&typeof entry==='object'&&!Array.isArray(entry)&&(Object.getPrototypeOf(entry)===Object.prototype||Object.getPrototypeOf(entry)===null);
  if(!record(value)||!record(value.users)||!record(value.sessions)||Object.values(value.users).some(user=>!record(user))||Object.values(value.sessions).some(session=>!record(session)))throw new Error('Invalid staged authentication tables.');
  // Fail before disk on unsupported/non-finite JSON, rather than silently
  // persisting omitted credentials or a Promise-shaped record.
  const text=JSON.stringify({users:value.users,sessions:value.sessions},(_key,item)=>{if(['undefined','function','symbol','bigint'].includes(typeof item)||typeof item==='number'&&!Number.isFinite(item))throw new Error('Authentication tables require finite JSON values.');return item;});
  return {text,tables:JSON.parse(text)};
}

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
      if(pending[0].kind==='auth'){
        const entry=pending.shift();
        try{
          const database=getDatabase(),input=freezeDetached(structuredClone({users:database.users,sessions:database.sessions}));
          const staged=entry.stage(input,{now:Date.now()});
          if(staged&&typeof staged.then==='function'){Promise.resolve(staged).catch(()=>{});throw new Error('Authentication staging must return a synchronous result.');}
          if(!staged||typeof staged!=='object')throw new Error('Authentication staging must return a synchronous result.');
          const {text,tables}=authSnapshot(staged),value=structuredClone(staged.value);
          if(staged.users!==input.users||staged.sessions!==input.sessions){
            await atomicWrite(authFile,text);
            // Publish before resolving OR capturing the next generic save.
            // Workspace tables and their live mutations are never replaced.
            const current=getDatabase();current.users=tables.users;current.sessions=tables.sessions;
          }
          entry.resolve(value);
        }catch(error){entry.reject(error);}
        // Failed staged payloads never enter retryScopes or later auto-commit.
        continue;
      }
      const boundary=pending.findIndex(entry=>entry.kind==='auth');
      const captured=pending.splice(0,boundary<0?pending.length:boundary);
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
    const promise = new Promise((resolve, reject) => pending.push({ kind:'save', scopes, resolve, reject }));
    if (!writing) { writing = true; setImmediate(drain); }
    return promise;
  }
  function transactAuth(stage){
    if(typeof stage!=='function')throw new TypeError('Authentication transaction needs a stage builder.');
    const promise=new Promise((resolve,reject)=>pending.push({kind:'auth',stage,resolve,reject}));
    if(!writing){writing=true;setImmediate(drain);}return promise;
  }
  return { load, save, transactAuth };
}
