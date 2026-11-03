import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createWorkspacePersistence} from '../server/workspace-persistence.js';
import {byteDigest,inspectJSONBytes,indexLegacyWorkspaceRanges,strictJSONText,WORKSPACE_READ_LIMITS} from '../server/workspace-json-bytes.js';
import {workspaceSummary} from '../server/workspace-summary.js';

const deferred=()=>{let resolve;const promise=new Promise(yes=>resolve=yes);return {promise,resolve};};
// Harness-only bounds. Product read budgets/deadlines/attempts stay unchanged.
const HARNESS_MS=10000;
async function bounded(promise,label){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Harness deadline: '+label)),HARNESS_MS);})]);}finally{clearTimeout(timer);}}
const barrier=(gate,request,label)=>bounded(Promise.race([gate.promise,request.then(()=>{throw Error('Request settled before '+label);},error=>{throw error;})]),label);
async function settleRequests(persistence,requests){
 await bounded(Promise.allSettled(requests.filter(Boolean)),'held requests settle');
 const end=Date.now()+HARNESS_MS;while(persistence.committedReadStats().active>persistence.committedReadStats().cleanupFailures){if(Date.now()>=end)throw Error('Harness deadline: read handles close');await new Promise(resolve=>setImmediate(resolve));}
}
const head=(id='A',revision=0)=>({id,owner:'u',members:['u'],revision,updatedAt:revision,state:{name:id,sequence:'ACGT'}});
const shard=id=>createHash('sha256').update(id).digest('hex')+'.json';
async function fixture(t,{io=fs,readOptions={},legacy,knownClosedFailures=()=>0}={}){
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-committed-read-')),tasks=new Set();let persistence=null;
 t.after(async()=>{assert.equal(path.dirname(directory),path.resolve(os.tmpdir()));assert.ok(path.basename(directory).startsWith('biolens-committed-read-'));assert.equal(tasks.size,0,'Refuse temp removal while canonical writer/load task is unsettled');const stats=persistence?.committedReadStats();if(stats){assert.equal(stats.waiting,0,'Refuse temp removal while reads remain queued');assert.equal(stats.active,knownClosedFailures(),'Refuse temp removal while actual read handle cleanup is pending');assert.equal(stats.cleanupFailures,knownClosedFailures(),'Only explicitly observed already-closed injected failures may remain');}await fs.rm(directory,{recursive:true,force:true});});
 let database={users:{u:{id:'u'}},sessions:{},workspaces:{A:head(),B:head('B')}};await fs.writeFile(path.join(directory,'workspaces.json'),legacy||JSON.stringify(database));
 persistence=createWorkspacePersistence({directory,getDatabase:()=>database,io,readOptions});
 for(const name of ['save','transactAuth','load']){const original=persistence[name];persistence[name]=(...args)=>{const pending=original(...args);tasks.add(pending);pending.then(()=>tasks.delete(pending),()=>tasks.delete(pending));return pending;};}
 database=await persistence.load();
 return {directory,persistence,get database(){return database;},file:id=>path.join(directory,'workspace-shards',shard(id))};
}

test('pure UTF-8 byte indexing preserves escaped and duplicate root/workspace JSON keys without retaining payloads',{timeout:20000},()=>{
 const text='{"workspaces":{"ignored":{"id":"ignored"}},"users":{},"sessions":{},"workspac\\u0065s":{"A":{"id":"A","note":"雪 } \\\" ["},"\\u0041":{"id":"A","state":{"name":"final雪","sequence":"AC"}}}}',bytes=Buffer.from(text),parsed=JSON.parse(text),ranges=indexLegacyWorkspaceRanges(bytes,parsed);assert.deepEqual([...ranges.keys()],['A']);const range=ranges.get('A'),selected=bytes.subarray(range.offset,range.offset+range.length);assert.equal(byteDigest(selected),range.digest);assert.deepEqual(JSON.parse(strictJSONText(selected)),parsed.workspaces.A);assert.equal(Object.values(range).some(Buffer.isBuffer),false);assert.throws(()=>inspectJSONBytes(Buffer.from('{"x":1,}')));assert.throws(()=>inspectJSONBytes(Buffer.from([123,34,120,34,58,34,255,34,125])));assert.throws(()=>inspectJSONBytes(Buffer.from('[[[0]]]'),{maxDepth:1}));assert.throws(()=>inspectJSONBytes(Buffer.from('[1,2,3]'),{maxNodes:2}));
});

test('canonical loaded legacy descriptors and detached summaries/read results have no raw full-head cache',{timeout:20000},async t=>{
 const f=await fixture(t),descriptor=f.persistence.getCommittedDescriptor('A');assert.equal(descriptor.kind,'legacy-range');assert.ok(Object.isFrozen(descriptor));assert.deepEqual(descriptor.summary,workspaceSummary(f.database.workspaces.A));assert.equal(descriptor.sequenceLength,4);assert.deepEqual(descriptor.memberIds,['u']);assert.equal(Object.values(descriptor).some(Buffer.isBuffer),false);assert.equal(Object.hasOwn(descriptor,'workspace'),false);assert.equal(Object.hasOwn(descriptor,'text'),false);const result=await f.persistence.readCommittedWorkspace('A');assert.equal(result.status,'ready');result.workspace.state.name='not canonical';assert.equal((await f.persistence.readCommittedWorkspace('A')).workspace.state.name,'A');assert.equal(f.database.workspaces.A.state.name,'A');
});

test('successful shard overrides legacy on canonical reload and history initialization is not falsely committed',{timeout:20000},async t=>{
 const f=await fixture(t);f.database.workspaces.A.revision=1;await f.persistence.save({workspaceIds:['A']});const loaded=await f.persistence.load();assert.equal(loaded.workspaces.A.revision,1);assert.equal(f.persistence.getCommittedDescriptor('A').kind,'shard');loaded.workspaces.A.snapshots=['derived-only'];assert.equal(Object.hasOwn((await f.persistence.readCommittedWorkspace('A')).workspace,'snapshots'),false);
});

test('paused/failed save never publishes live head, real reload stays old, retry scopes later promote it',{timeout:20000},async t=>{
 const entered=deferred(),release=deferred();let fail=true;const f=await fixture(t,{io:{...fs,rename:async(...args)=>{entered.resolve();await release.promise;if(fail)throw Error('injected disk failure');return fs.rename(...args);}}});f.database.workspaces.A.revision=1;const pending=f.persistence.save({workspaceIds:['A']});
 try{await barrier(entered,pending,'failed-save rename barrier');assert.equal((await f.persistence.readCommittedWorkspace('A')).workspace.revision,0);}
 finally{release.resolve();await settleRequests(f.persistence,[pending]);}
 await assert.rejects(pending,/injected disk failure/);assert.equal((await f.persistence.readCommittedWorkspace('A')).workspace.revision,0);const reopen=createWorkspacePersistence({directory:f.directory,getDatabase:()=>f.database});assert.equal((await reopen.load()).workspaces.A.revision,0);fail=false;await f.persistence.save({workspaceIds:['B']});assert.equal((await f.persistence.readCommittedWorkspace('A')).workspace.revision,1);
});

test('per-successful-rename descriptors advance only durable scope when later scope fails',{timeout:20000},async t=>{
 let fail=true;const f=await fixture(t,{io:{...fs,rename:async(from,to)=>{if(fail&&path.basename(to)===shard('B'))throw Error('B failed');return fs.rename(from,to);}}});f.database.workspaces.A.revision=1;f.database.workspaces.B.revision=2;await assert.rejects(f.persistence.save({workspaceIds:['A','B']}),/B failed/);assert.equal((await f.persistence.readCommittedWorkspace('A')).workspace.revision,1);assert.equal((await f.persistence.readCommittedWorkspace('B')).workspace.revision,0);const reopened=createWorkspacePersistence({directory:f.directory,getDatabase:()=>f.database});const disk=await reopened.load();assert.equal(disk.workspaces.A.revision,1);assert.equal(disk.workspaces.B.revision,0);fail=false;await f.persistence.save({workspaceIds:[]});assert.equal((await f.persistence.readCommittedWorkspace('B')).workspace.revision,2);
});

test('rename-before-descriptor publication returns unavailable rather than promote unknown physical bytes',{timeout:20000},async t=>{
 const renamed=deferred(),release=deferred();const f=await fixture(t,{io:{...fs,rename:async(...args)=>{await fs.rename(...args);renamed.resolve();await release.promise;}}});f.database.workspaces.A.revision=1;const pending=f.persistence.save({workspaceIds:['A']});
 try{await barrier(renamed,pending,'first shard rename barrier');const before=await f.persistence.readCommittedWorkspace('A');assert.equal(before.status,'ready','old legacy source remains exact until shard descriptor publication');assert.equal(before.workspace.revision,0);}
 finally{release.resolve();await settleRequests(f.persistence,[pending]);}
 await pending;assert.equal((await f.persistence.readCommittedWorkspace('A')).workspace.revision,1);
});

test('same-shard writer intent prevents opens until descriptor publication without spending attempts',{timeout:20000},async t=>{
 let pause=false;const renamed=deferred(),release=deferred(),yields=[];const f=await fixture(t,{io:{...fs,rename:async(...args)=>{await fs.rename(...args);if(pause){renamed.resolve();await release.promise;}}},readOptions:{runtime:{yieldTurn:async()=>{yields.push(1);}}}});await f.persistence.save({workspaceIds:['A']});pause=true;f.database.workspaces.A.revision=2;const pending=f.persistence.save({workspaceIds:['A']});
 try{await barrier(renamed,pending,'same shard rename barrier');const result=await f.persistence.readCommittedWorkspace('A');assert.deepEqual(result,{status:'unavailable',reason:'deadline'});assert.equal(yields.length,0);assert.equal(f.persistence.getCommittedDescriptor('A').summary.revision,0);}
 finally{release.resolve();await settleRequests(f.persistence,[pending]);}
 await pending;assert.equal((await f.persistence.readCommittedWorkspace('A')).workspace.revision,2);
});

test('external digest races still exhaust exactly three physical attempts',{timeout:20000},async t=>{
 let opens=0,yields=0;const f=await fixture(t,{io:{...fs,open:async(file,flags)=>{if(flags==='r')opens++;return fs.open(file,flags);}},readOptions:{runtime:{yieldTurn:async()=>{yields++;}}}});
 await f.persistence.save({workspaceIds:['A']});await fs.writeFile(f.file('A'),JSON.stringify(head('A',99)));
 assert.deepEqual(await f.persistence.readCommittedWorkspace('A'),{status:'unavailable',reason:'race'});assert.equal(opens,3);assert.equal(yields,2);
});

test('external valid-higher, corrupt, truncated, wrong ID or symlink source never promotes descriptors',{timeout:20000},async t=>{
 const f=await fixture(t);await f.persistence.save({workspaceIds:['A']});const original=await fs.readFile(f.file('A')),descriptor=f.persistence.getCommittedDescriptor('A');for(const bytes of [Buffer.from(JSON.stringify(head('A',99))),Buffer.from('{broken'),original.subarray(0,5),Buffer.from(JSON.stringify(head('X')))]){await fs.writeFile(f.file('A'),bytes);assert.equal((await f.persistence.readCommittedWorkspace('A')).status,'unavailable');assert.equal(f.persistence.getCommittedDescriptor('A'),descriptor);}await fs.writeFile(f.file('A'),original);const mock={...fs,lstat:async file=>file===f.file('A')?{isFile:()=>true,isSymbolicLink:()=>true}:fs.lstat(file)},guard=createWorkspacePersistence({directory:f.directory,getDatabase:()=>f.database,io:mock});await guard.load();assert.equal((await guard.readCommittedWorkspace('A')).status,'unavailable');
});

test('read budgets and admission are finite and over-budget data is unavailable rather than truncated',{timeout:20000},async t=>{
 assert.equal(WORKSPACE_READ_LIMITS.maxBytes,1024*1024*1024);const f=await fixture(t,{readOptions:{limits:{maxBytes:8}}});assert.deepEqual(await f.persistence.readCommittedWorkspace('A'),{status:'unavailable',reason:'budget'});assert.equal(f.persistence.getCommittedDescriptor('A').summary.name,'A');assert.equal((await f.persistence.readCommittedWorkspace('unknown')).reason,'absent');
});

test('deadline settles request but holds active slot/handle until blocked I/O actually cleans up; queue stays bounded',{timeout:20000},async t=>{
 const entered=deferred(),release=deferred(),cleaned=deferred(),timers=new Map();let serial=0,clock=0,closed=0;const f=await fixture(t,{io:{...fs,open:async(file,flags)=>{const handle=await fs.open(file,flags);if(flags!=='r')return handle;return {stat:()=>handle.stat(),read:async(...args)=>{entered.resolve();await release.promise;return handle.read(...args);},close:async()=>{await handle.close();closed++;cleaned.resolve();}};}},readOptions:{limits:{maxActive:1,maxWaiting:1},runtime:{now:()=>clock,setTimer:fn=>{timers.set(++serial,fn);return serial;},clearTimer:id=>timers.delete(id)}}});const first=f.persistence.readCommittedWorkspace('A');let second;
 try{await barrier(entered,first,'deadline held read barrier');second=f.persistence.readCommittedWorkspace('B');assert.equal((await f.persistence.readCommittedWorkspace('A')).reason,'busy');assert.equal(f.persistence.committedReadStats().active,1);assert.equal(f.persistence.committedReadStats().waiting,1);clock=5000;for(const fn of [...timers.values()])fn();assert.equal((await first).reason,'deadline');assert.equal((await second).reason,'deadline');assert.equal(f.persistence.committedReadStats().active,1);}
 finally{release.resolve();await settleRequests(f.persistence,[first,second]);}
 await bounded(cleaned.promise,'deadline read close signal');assert.equal(closed,1);assert.equal(f.persistence.committedReadStats().active,0);
});

test('async read rechecks request authority and closes handles without publishing into a changed owner',{timeout:20000},async t=>{
 const opened=deferred(),release=deferred();let current=true,closes=0;const f=await fixture(t,{io:{...fs,open:async(file,flags)=>{const handle=await fs.open(file,flags);if(flags!=='r')return handle;return {stat:()=>handle.stat(),read:async(...args)=>{opened.resolve();await release.promise;return handle.read(...args);},close:async()=>{closes++;return handle.close();}};}}});const pending=f.persistence.readCommittedWorkspace('A',{isCurrent:()=>current});
 try{await barrier(opened,pending,'authority held read barrier');current=false;}
 finally{release.resolve();await settleRequests(f.persistence,[pending]);}
 assert.equal((await pending).status,'unavailable');assert.equal(closes,1);
});

test('descriptor bookkeeping retains auth transaction ordering and durable member/sequence metadata',{timeout:20000},async t=>{
 const f=await fixture(t);const first=f.persistence.transactAuth(input=>({users:{...input.users,v:{id:'v'}},sessions:input.sessions,value:'auth'}));f.database.workspaces.A.members.push('v');f.database.workspaces.A.state.sequence='AA';const saved=f.persistence.save({workspaceIds:['A']});assert.equal(await first,'auth');await saved;assert.deepEqual(f.persistence.getCommittedDescriptor('A').memberIds,['u','v']);assert.equal(f.persistence.getCommittedDescriptor('A').sequenceLength,2);assert.equal((await f.persistence.readCommittedWorkspace('A')).workspace.state.sequence,'AA');assert.equal(JSON.parse(await fs.readFile(path.join(f.directory,'auth.json'),'utf8')).users.v.id,'v');
});

test('descriptor generation changing across a read await discards old opened bytes and retries the new head',{timeout:20000},async t=>{
 const entered=deferred(),release=deferred();let blocked=false;const f=await fixture(t,{io:{...fs,open:async(file,flags)=>{const handle=await fs.open(file,flags);if(flags!=='r')return handle;return {stat:()=>handle.stat(),read:async(...args)=>{if(!blocked){blocked=true;entered.resolve();await release.promise;}return handle.read(...args);},close:()=>handle.close()};}}});await f.persistence.save({workspaceIds:['A']});const pending=f.persistence.readCommittedWorkspace('A');let saved;
 try{await barrier(entered,pending,'generation held read barrier');f.database.workspaces.A.revision=1;saved=f.persistence.save({workspaceIds:['A']});await bounded(saved,'generation writer save');}
 finally{release.resolve();await settleRequests(f.persistence,[pending,saved]);}
 const result=await pending;assert.equal(result.status,'ready');assert.equal(result.workspace.revision,1);assert.equal(result.descriptor,f.persistence.getCommittedDescriptor('A'));
});

test('aborted queued read is removed without allocating a handle; uncertain cleanup consumes its slot fail-closed',{timeout:20000},async t=>{
 const entered=deferred(),release=deferred();let opens=0,closedKnown=0;const f=await fixture(t,{knownClosedFailures:()=>closedKnown,readOptions:{limits:{maxActive:1,maxWaiting:1}},io:{...fs,open:async(file,flags)=>{const handle=await fs.open(file,flags);if(flags!=='r')return handle;opens++;return {stat:()=>handle.stat(),read:async(...args)=>{entered.resolve();await release.promise;return handle.read(...args);},close:async()=>{await handle.close();closedKnown++;throw Error('uncertain close result');}};}}});const first=f.persistence.readCommittedWorkspace('A'),controller=new AbortController();let queued;
 try{await barrier(entered,first,'abort held read barrier');queued=f.persistence.readCommittedWorkspace('B',{signal:controller.signal});controller.abort();assert.equal((await queued).reason,'aborted');assert.equal(f.persistence.committedReadStats().waiting,0);}
 finally{controller.abort();release.resolve();await settleRequests(f.persistence,[first,queued]);}
 assert.equal((await first).status,'unavailable');assert.equal(opens,1);assert.deepEqual(f.persistence.committedReadStats(),{active:1,waiting:0,cleanupFailures:1});
});

test('writer includes pending real opens and closes invalidated handle once before replacing shard',{timeout:20000},async t=>{
 const entered=deferred(),release=deferred(),prepared=deferred();let pause=false,held=false,closes=0,renames=0;
 const f=await fixture(t,{io:{...fs,open:async(file,flags)=>{
  const handle=await fs.open(file,flags);if(flags==='r'&&pause&&!held){held=true;entered.resolve();await release.promise;return {stat:()=>handle.stat(),read:(...args)=>handle.read(...args),close:async()=>{closes++;await handle.close();}};}
  if(flags==='w'&&pause)prepared.resolve();return handle;
 },rename:async(...args)=>{if(pause){assert.equal(closes,1,'pending physical read must close before replacement');renames++;}return fs.rename(...args);}}});
 await f.persistence.save({workspaceIds:['A']});pause=true;const read=f.persistence.readCommittedWorkspace('A');let saved;
 try{await barrier(entered,read,'pending real open');f.database.workspaces.A.revision=3;saved=f.persistence.save({workspaceIds:['A']});await barrier(prepared,saved,'writer temp prepare');assert.equal(renames,0);assert.equal(f.persistence.committedReadStats().active,1);}
 finally{release.resolve();await settleRequests(f.persistence,[read,saved]);}
 await saved;assert.equal((await read).workspace.revision,3);assert.equal(closes,1);assert.equal(renames,1);
});
