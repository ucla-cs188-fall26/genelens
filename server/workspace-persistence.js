import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {byteDigest,strictJSONText,indexLegacyWorkspaceRanges} from './workspace-json-bytes.js';
import {committedWorkspaceMetadata} from './workspace-summary.js';
import {createCommittedWorkspaceReader} from './workspace-committed-reader.js';
import {createWorkspaceReadLeases} from './workspace-read-leases.js';
import {canonicalInput} from '../shared/analysis-run.js';
import {generationRecoveryLedger,generationRecoveryHash} from './generation-recovery-contract.js';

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
export function createWorkspacePersistence({ directory, getDatabase, beforeWorkspaceSave = () => {}, io = fs, readOptions = {} }) {
  const shards = path.join(directory, 'workspace-shards');
  const authFile = path.join(directory, 'auth.json');
  let pending = [], writing = false;
  const retryScopes = new Set();
  const committed=new Map();let generation=0,physicalDirectory=path.resolve(directory);
  const leases=createWorkspaceReadLeases();
  const reader=createCommittedWorkspaceReader({io,leases,getDescriptor:id=>committed.get(id),limits:readOptions.limits,runtime:readOptions.runtime});

  async function load() {
    await io.mkdir(shards, { recursive: true });
    physicalDirectory=await io.realpath(directory);
    let database = { users: {}, sessions: {}, workspaces: {} };
    const loaded=new Map();
    try {
      const raw=await io.readFile(path.join(directory,'workspaces.json')),bytes=Buffer.isBuffer(raw)?raw:Buffer.from(raw);
      database=JSON.parse(strictJSONText(bytes));
      for(const [id,range]of indexLegacyWorkspaceRanges(bytes,database))loaded.set(id,{kind:'legacy-range',path:path.join(physicalDirectory,'workspaces.json'),...range});
    }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    try {
      const auth = JSON.parse(await io.readFile(authFile, 'utf8'));
      database.users = auth.users; database.sessions = auth.sessions;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    for (const name of await io.readdir(shards)) {
      if (!/^[a-f0-9]{64}\.json$/.test(name)) continue;
      const raw=await io.readFile(path.join(shards,name)),bytes=Buffer.isBuffer(raw)?raw:Buffer.from(raw),workspace=JSON.parse(strictJSONText(bytes));
      if (typeof workspace.id !== 'string' || filename(workspace.id) !== name) throw new Error(`Invalid workspace shard: ${name}`);
      database.workspaces[workspace.id] = workspace;
      loaded.set(workspace.id,{kind:'shard',path:path.join(physicalDirectory,'workspace-shards',name),offset:0,length:bytes.length,digest:byteDigest(bytes)});
    }
    // Replace only after the whole canonical load validates successfully.
    const entries=[...loaded].map(([id,source])=>{
      if(database.workspaces[id]?.id!==id)throw new Error('Invalid loaded workspace identity: '+id);
      return [id,{...source,...committedWorkspaceMetadata(database.workspaces[id])}];
    });
    committed.clear();for(const [id,source]of entries)committed.set(id,Object.freeze({...source,generation:++generation}));
    return database;
  }

  async function atomicWrite(file, text, intent) {
    // Flush before rename; a failed write leaves the previous committed file intact.
    const handle = await io.open(file + '.tmp', 'w');
    try { await handle.writeFile(text); await handle.sync(); }
    finally { await handle.close(); }
    if(intent)await intent.quiesce();
    await io.rename(file + '.tmp', file);
  }

  async function drain() {
    while (pending.length) {
      if(pending[0].kind==='invitation'){
        const entry=pending.shift();
        try{
          const live=getDatabase().workspaces[entry.id];
          if(!live||live.owner!==entry.actor)throw Object.assign(Error('Only the owner can change invitations.'),{status:403});
          const detached=structuredClone(live);detached.invite=entry.invite;detached.inviteRole=entry.role;
          beforeWorkspaceSave(detached);
          const text=JSON.stringify(detached),file=path.join(shards,filename(entry.id));
          const descriptor=Object.freeze({kind:'shard',path:path.join(physicalDirectory,'workspace-shards',filename(entry.id)),offset:0,length:Buffer.byteLength(text),digest:byteDigest(text),...committedWorkspaceMetadata(detached)});
          const intent=leases.beginWrite(descriptor.path);
          try{await atomicWrite(file,text,intent);committed.set(entry.id,Object.freeze({...descriptor,generation:++generation}));}finally{intent.release();}
          if(getDatabase().workspaces[entry.id]!==live||live.owner!==entry.actor)throw Object.assign(Error('Invitation committed but workspace ownership changed. Read saved invitation before retrying.'),{status:409});
          live.invite=entry.invite;live.inviteRole=entry.role;
          entry.resolve({invite:entry.invite,role:entry.role});
        }catch(error){entry.reject(error);}
        // Failed staged invitations never enter generic retry scopes or live state.
        continue;
      }
      if(pending[0].kind==='recovery-metadata'){
        const entry=pending.shift();
        try{
          const live=getDatabase().workspaces[entry.id];if(!live)throw Error('Recovery workspace no longer exists.');
          const detached=structuredClone(live),staged=entry.stage(freezeDetached(structuredClone(live)));
          if(staged&&typeof staged.then==='function'){Promise.resolve(staged).catch(()=>{});throw Error('Recovery metadata staging must be synchronous.');}
          if(!staged||!staged.patch||Object.keys(staged.patch).some(key=>!['archives','quarantine','ledgerGuard'].includes(key)))throw Error('Invalid recovery metadata patch.');
          const patch=structuredClone(staged.patch),value=structuredClone(staged.value),guards=[];
          for(const item of patch.archives||[]){
            const original=live.computationRuns?.find(run=>run.id===item.runId),target=detached.computationRuns?.find(run=>run.id===item.runId);
            if(!original||!target||original.userId!==item.userId||!['completed','failed','cancelled'].includes(original.status))throw Error('Recovery archive target is no longer terminal or owned.');
            guards.push({original,id:item.runId,identity:canonicalInput(original)});target.recoveryArchive=item.archive;
          }
          if(patch.quarantine){detached.generationRecoveryQuarantines=[...(detached.generationRecoveryQuarantines||[]),patch.quarantine];}
          beforeWorkspaceSave(detached);
          const text=JSON.stringify(detached),file=path.join(shards,filename(entry.id));
          const descriptor=Object.freeze({kind:'shard',path:path.join(physicalDirectory,'workspace-shards',filename(entry.id)),offset:0,length:Buffer.byteLength(text),digest:byteDigest(text),...committedWorkspaceMetadata(detached)});
          const intent=leases.beginWrite(descriptor.path);
          try{await atomicWrite(file,text,intent);committed.set(entry.id,Object.freeze({...descriptor,generation:++generation}));}finally{intent.release();}
          // Only publish recovery fields, never replace live DNA/history/runs.
          // If the target was replaced during I/O, the committed descriptor still
          // identifies the exact disk snapshot, but no stale receipt is returned.
          if(getDatabase().workspaces[entry.id]!==live||guards.some(guard=>live.computationRuns?.find(run=>run.id===guard.id)!==guard.original||canonicalInput(guard.original)!==guard.identity)||patch.ledgerGuard&&generationRecoveryHash(generationRecoveryLedger(live,patch.ledgerGuard.userId))!==patch.ledgerGuard.sha256)throw Object.assign(Error('Recovery metadata committed but live target changed; reread the durable workspace before retrying.'),{status:409});
          for(const item of patch.archives||[])live.computationRuns.find(run=>run.id===item.runId).recoveryArchive=item.archive;
          if(patch.quarantine)live.generationRecoveryQuarantines=[...(live.generationRecoveryQuarantines||[]),patch.quarantine];
          entry.resolve(value);
        }catch(error){entry.reject(error);}
        // A failed detached stage is never exposed or enrolled in retryScopes.
        continue;
      }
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
      const boundary=pending.findIndex(entry=>entry.kind!=='save');
      const captured=pending.splice(0,boundary<0?pending.length:boundary);
      const scopes = new Set([...retryScopes, ...captured.flatMap(entry => entry.scopes)]);
      retryScopes.clear();
      try {
        const database = getDatabase();
        // Capture all data synchronously before any disk I/O; later saves must wait
        // for their own generation even when they mutate the same workspace.
        const writes = [...scopes].map(scope => {
          if (scope === null) return [authFile, JSON.stringify({ users: database.users, sessions: database.sessions }),null,null];
          const workspace = database.workspaces[scope];
          if (!workspace) throw new Error(`Cannot persist missing workspace: ${scope}`);
          beforeWorkspaceSave(workspace);
          const text=JSON.stringify(workspace),metadata=committedWorkspaceMetadata(workspace);
          if(workspace.id!==scope)throw new Error('Workspace identity does not match persistence scope: '+scope);
          return [path.join(shards,filename(scope)),text,scope,Object.freeze({kind:'shard',path:path.join(physicalDirectory,'workspace-shards',filename(scope)),offset:0,length:Buffer.byteLength(text),digest:byteDigest(text),...metadata})];
        });
        for (const [file,text,scope,descriptor] of writes){
          const intent=scope===null?null:leases.beginWrite(descriptor.path);
          try{
            await atomicWrite(file,text,intent);
            if(scope!==null)committed.set(scope,Object.freeze({...descriptor,generation:++generation}));
          }finally{intent?.release();}
        }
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
  function transactInvitation(id,{actor,invite,role}){
    if(typeof id!=='string'||!id||typeof actor!=='string'||!actor||typeof invite!=='string'||!/^[a-f0-9]{48}$/.test(invite)||!['viewer','editor'].includes(role))return Promise.reject(TypeError('Invalid invitation transaction.'));
    const promise=new Promise((resolve,reject)=>pending.push({kind:'invitation',id,actor,invite,role,resolve,reject}));
    if(!writing){writing=true;setImmediate(drain);}return promise;
  }
  function transactRecoveryMetadata(id,stage){
    if(typeof id!=='string'||!id||typeof stage!=='function')throw TypeError('Recovery transaction requires workspace identity and synchronous stage.');
    const promise=new Promise((resolve,reject)=>pending.push({kind:'recovery-metadata',id,stage,resolve,reject}));
    if(!writing){writing=true;setImmediate(drain);}return promise;
  }
  return {load,save,transactAuth,transactInvitation,transactRecoveryMetadata,getCommittedDescriptor:id=>committed.get(id),listCommittedDescriptors:()=>[...committed.values()],readCommittedWorkspace:reader.read,committedReadStats:reader.stats};
}
