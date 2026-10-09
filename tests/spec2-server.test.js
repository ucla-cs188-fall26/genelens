import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { once } from 'node:events';
import os from 'node:os';
import path from 'node:path';

test('spec2 document API preserves authorship, exact annotations and safe imported history', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'biolens-spec2-'));
  let base;
  const process = spawn(globalThis.process.execPath, ['server/index.js'], { env: { ...globalThis.process.env, HOST: '127.0.0.1', PORT: '0', BIOLENS_DATA: directory }, stdio: 'pipe' });
  let logs = ''; process.stderr.on('data', chunk => logs += chunk); process.stdout.on('data', chunk => logs += chunk);
  t.after(async () => { if (process.exitCode === null) { const exited = once(process, 'exit'); process.kill(); await exited; } });
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (process.exitCode !== null) break;
    const address = logs.match(/BioLens server listening on (http:\/\/127\.0\.0\.1:\d+)/);
    if (address) base = `${address[1]}/api`;
    try { if (base) ready = (await fetch(`${base}/health`)).ok; } catch {}
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.ok(ready, `Server starts: ${logs}`);
  const cookies = {};
  async function request(actor, endpoint, payload) {
    const response = await fetch(`${base}${endpoint}`, { method: payload === undefined ? 'GET' : 'POST', headers: { ...(cookies[actor] ? { Cookie: cookies[actor] } : {}), ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: payload === undefined ? undefined : JSON.stringify(payload) });
    if (response.headers.get('set-cookie')) cookies[actor] = response.headers.get('set-cookie').split(';')[0];
    return { status: response.status, body: await response.json() };
  }
  const alice = (await request('alice', '/auth/guest', {})).body.user;
  await request('bob', '/auth/guest', {}); await request('viewer', '/auth/guest', {});
  let counter = 0;
  async function create() {
    const created = await request('alice', '/workspaces', { name: 'Spec2 API acceptance' });
    assert.equal(created.status, 201);
    return (await event(created.body, 'alice', 'load', { sequence: 'AACCGG', genome: 'custom', chrom: 'construct', start: 0 })).body.workspace;
  }
  function event(workspace, actor, type, payload, revision = workspace.revision) { return request(actor, `/workspaces/${workspace.id}/events`, { id: `spec2-${counter++}`, revision, type, payload }); }
  async function join(workspace, actor, role = 'editor') {
    const invitation = await request('alice', `/workspaces/${workspace.id}/invite`, { role });
    assert.equal((await request(actor, '/join', { invite: invitation.body.invite })).status, 200);
  }
  await t.test('grouped local undo and redo preserve a later collaborator base', async () => {
    let workspace = await create(); await join(workspace, 'bob');
    workspace = (await event(workspace, 'alice', 'edit', { start: 1, end: 1, sequence: 'T', transactionId: 'typing' })).body.workspace;
    workspace = (await event(workspace, 'alice', 'edit', { start: 2, end: 2, sequence: 'G', transactionId: 'typing' })).body.workspace;
    workspace = (await event(workspace, 'bob', 'edit', { start: 7, end: 8, sequence: 'A' })).body.workspace;
    const undone = await request('alice', `/workspaces/${workspace.id}/undo`, {});
    assert.equal(undone.status, 200); assert.equal(undone.body.workspace.state.sequence, 'AACCGA');
    assert.equal(undone.body.event.userId, alice.id); assert.equal(undone.body.event.undoGroup.length, 2);
    const redone = await request('alice', `/workspaces/${workspace.id}/undo`, { redo: true });
    assert.equal(redone.status, 200); assert.equal(redone.body.workspace.state.sequence, 'ATGACCGA');
    const imported = await request('alice', '/workspaces/import', { format: 'biolens-project', workspace: redone.body.workspace });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    assert.equal(imported.body.state.sequence, 'ATGACCGA');
  });
  await t.test('overlap stores the original proposal and explicit resolution is reversible', async () => {
    let workspace = await create(); await join(workspace, 'bob'); const parent = workspace.revision;
    workspace = (await event(workspace, 'alice', 'edit', { start: 1, end: 3, sequence: 'TT' })).body.workspace;
    const proposal = { start: 1, end: 2, sequence: 'G' };
    const rejected = await event(workspace, 'bob', 'edit', proposal, parent);
    assert.equal(rejected.status, 409); assert.deepEqual(rejected.body.conflict.payload, proposal);
    assert.equal(rejected.body.workspace.state.sequence, 'ATTCGG');
    const conflict = rejected.body.conflict;
    const resolved = await request('alice', `/workspaces/${workspace.id}/conflicts/${conflict.id}/resolve`, { revision: workspace.revision, resolution: 'apply-reviewed', payload: proposal });
    assert.equal(resolved.status, 200); assert.equal(resolved.body.workspace.state.sequence, 'AGTCGG');
    assert.equal(resolved.body.workspace.conflicts[0].status, 'resolved');
    const undone = await request('alice', `/workspaces/${workspace.id}/undo`, {});
    assert.equal(undone.body.workspace.state.sequence, 'ATTCGG');
  });
  await t.test('viewer cannot write but can create an independently editable copy', async () => {
    const workspace = await create(); await join(workspace, 'viewer', 'viewer');
    assert.equal((await event(workspace, 'viewer', 'edit', { start: 0, end: 1, sequence: 'T' })).status, 403);
    assert.equal((await request('viewer', `/workspaces/${workspace.id}/undo`, {})).status, 403);
    const copy = await request('viewer', `/workspaces/${workspace.id}/copy`, {});
    assert.equal(copy.status, 201); assert.notEqual(copy.body.id, workspace.id);
    const edited = await event(copy.body, 'viewer', 'edit', { start: 0, end: 1, sequence: 'T' });
    assert.equal(edited.status, 200); assert.equal(edited.body.workspace.state.sequence, 'TACCGG');
    assert.equal((await request('alice', `/workspaces/${workspace.id}`)).body.state.sequence, 'AACCGG');
  });
  await t.test('stale pin placement is rejected and client inverse metadata cannot alter mapping', async () => {
    let workspace = await create(); const parent = workspace.revision;
    workspace = (await event(workspace, 'alice', 'edit', { start: 0, end: 0, sequence: 'T', restoreSegments: [{ id: 'forged', offset: 0, length: 1, referenceStart: 999 }], restoreAnnotations: [{ id: 'forged', start: 0, end: 1 }] })).body.workspace;
    assert.equal(workspace.state.sequenceRevision.segments[0].referenceStart, null);
    assert.equal(workspace.state.annotations.length, 0);
    const stale = await event(workspace, 'alice', 'annotation', { kind: 'pin', boundary: 2 }, parent);
    assert.equal(stale.status, 409);
    assert.equal(stale.body.workspace.state.annotations.length, 0);
  });
  await t.test('anchor-only reference highlights survive stale edits, region loads and project roundtrips', async () => {
    let workspace = await create();
    const demo = await event(workspace, 'alice', 'load', { demonstration: true });
    assert.equal(demo.status, 200, JSON.stringify(demo.body));
    workspace = demo.body.workspace;
    const parent = workspace.revision;
    const anchor = { domain: 'reference', kind: 'interval', assembly: workspace.state.genome,
      contig: workspace.state.chrom, start: 50, end: 10_000_000, strand: '+' };
    const edited = await event(workspace, 'alice', 'edit', { start: 0, end: 0, sequence: 'T' });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    workspace = edited.body.workspace;
    // No legacy payload.start/end: broad scene gestures send their explicit identity only.
    const placed = await event(workspace, 'alice', 'annotation', { kind: 'highlight', anchor, label: 'Broad reference region' }, parent);
    assert.equal(placed.status, 200, JSON.stringify(placed.body));
    workspace = placed.body.workspace;
    const annotation = workspace.state.annotations[0];
    assert.deepEqual(annotation.anchor, anchor);
    assert.equal(annotation.start, anchor.start); assert.equal(annotation.end, anchor.end);
    assert.equal(annotation.author, alice.id);
    const loaded = await event(workspace, 'alice', 'load', { genome: 'custom', chrom: 'different-region', start: 0, sequence: 'GGCC' });
    assert.equal(loaded.status, 200, JSON.stringify(loaded.body));
    workspace = loaded.body.workspace;
    assert.deepEqual(workspace.state.annotations, [annotation]);
    const current = await request('alice', `/workspaces/${workspace.id}`);
    assert.deepEqual(current.body.state.annotations, [annotation]);
    const imported = await request('alice', '/workspaces/import', { format: 'biolens-project', workspace });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    assert.deepEqual(imported.body.state.annotations, [annotation]);
    const malformed = await event(workspace, 'alice', 'annotation', { kind: 'highlight', anchor: { ...anchor, end: -1 } });
    assert.equal(malformed.status, 400);
  });
  await t.test('optional compact acknowledgements preserve default responses and duplicate operation identity', async () => {
    const workspace=await create(), id=`compact-${counter++}`;
    const payload={id,revision:workspace.revision,type:'edit',payload:{start:0,end:1,sequence:'T'},compact:true};
    const result=await request('alice',`/workspaces/${workspace.id}/events`,payload);
    assert.equal(result.status,200);assert.equal(result.body.workspace,undefined);assert.equal(result.body.revision,workspace.revision+1);assert.equal(result.body.event.id,id);
    const duplicate=await request('alice',`/workspaces/${workspace.id}/events`,payload);
    assert.deepEqual(duplicate.body,result.body);
    const current=await request('alice',`/workspaces/${workspace.id}`);assert.equal(current.body.state.sequence,'TACCGG');
  });
  await t.test('named revision bookmarks reject future targets and viewer writes', async () => {
    let workspace=await create();await join(workspace,'viewer','viewer');const target=workspace.revision;
    const invalid=await event(workspace,'alice','bookmark',{label:'Future',revision:target+1});assert.equal(invalid.status,400);
    const created=await event(workspace,'alice','bookmark',{label:'Before edits',revision:target,bookmarkId:'client-forged-id'});
    assert.equal(created.status,200);workspace=created.body.workspace;
    const bookmark=workspace.state.versionBookmarks[0];assert.equal(bookmark.revision,target);assert.equal(bookmark.author,alice.id);assert.equal(bookmark.id,created.body.event.id);
    const copy=await request('alice',`/workspaces/${workspace.id}/copy`,{});assert.equal(copy.status,201);assert.deepEqual(copy.body.state.versionBookmarks,[]);assert.deepEqual(copy.body.initial.versionBookmarks,[]);
    const imported=await request('alice','/workspaces/import',{format:'biolens-project',workspace});assert.equal(imported.status,201);assert.equal(imported.body.state.versionBookmarks[0].id,bookmark.id);
    assert.equal((await event(workspace,'viewer','bookmark',{label:'Read only',revision:target})).status,403);
    const removed=await event(workspace,'alice','removeBookmark',{id:bookmark.id});assert.deepEqual(removed.body.workspace.state.versionBookmarks,[]);
    const restored=await request('alice',`/workspaces/${workspace.id}/undo`,{});assert.equal(restored.status,200);assert.equal(restored.body.workspace.state.versionBookmarks[0].id,bookmark.id);
  });
  await t.test('project roundtrip retains pin and locus sketch while rebuilding forged inverse data', async () => {
    let workspace = await create();
    workspace = (await event(workspace, 'alice', 'annotation', { kind: 'pin', boundary: 2, label: 'Between bases 2 and 3' })).body.workspace;
    workspace = (await event(workspace, 'alice', 'annotation', { kind: 'locus-sketch', start: 1, end: 4, points: [[0,0,0.5],[1,1,1]], plane: { origin: [0,0,0], quaternion: [0,0,0,1] }, label: 'Anchored sketch' })).body.workspace;
    workspace = (await event(workspace, 'alice', 'edit', { start: 5, end: 6, sequence: 'A' })).body.workspace;
    const bundle = { format: 'biolens-project', workspace: structuredClone(workspace) };
    bundle.workspace.events.at(-1).inverse = { type: 'edit', payload: { start: 0, end: 6, sequence: 'TTTTTT' } };
    const imported = await request('alice', '/workspaces/import', bundle);
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    assert.deepEqual(imported.body.state.annotations, workspace.state.annotations);
    assert.equal(imported.body.events.at(-1).inverse.payload.start, 5);
    const undone = await request('alice', `/workspaces/${imported.body.id}/undo`, {});
    assert.equal(undone.status, 200); assert.equal(undone.body.workspace.state.sequence, 'AACCGG');
    assert.equal(undone.body.workspace.state.annotations[0].anchor.boundary, 2);
    const invalid = structuredClone(bundle); invalid.workspace.state.annotations[0].label = 'Unrecorded mutation';
    assert.equal((await request('alice', '/workspaces/import', invalid)).status, 400);
    const forgedReference = structuredClone(bundle); forgedReference.workspace.state.reference = 'TTTTTT';
    const rejectedReference = await request('alice', '/workspaces/import', forgedReference);
    assert.equal(rejectedReference.status, 400); assert.match(rejectedReference.body.error, /reference/);
    const forgedMapping = structuredClone(bundle); forgedMapping.workspace.state.sequenceRevision.segments[0].referenceStart = 999;
    const rejectedMapping = await request('alice', '/workspaces/import', forgedMapping);
    assert.equal(rejectedMapping.status, 400); assert.match(rejectedMapping.body.error, /sequenceRevision/);
  });
});
