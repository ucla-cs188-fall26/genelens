import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { transform } from 'esbuild';

const require = createRequire(import.meta.url);
const source = await readFile(new URL('../src/WorkspaceStatusbar.jsx', import.meta.url), 'utf8');
const { code } = await transform(source
  .replace('from "react"', `from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`)
  .replace("import { ActionStatusText } from './ActionStatus.js';", 'const ActionStatusText="test-action-status";'), { loader: 'jsx', format: 'esm' });
const Statusbar = (await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)).default;
const defaults = { actionStatus: {}, statusIdentity: { workspaceId: 'w', userId: 'u' }, viewDirty: { current: false }, online: true, syncPaused: false, canToggleSync: true, genome: 'hg38', chrom: 'chr11', sequenceLength: 1234 };
function nodes(node) {
  if (!node || typeof node !== 'object') return [];
  return [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)];
}
function text(node) {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node !== 'object') return String(node);
  return [node.props?.children].flat(Infinity).map(text).join('');
}

test('production statusbar preserves footer DOM and canonical status subscription inputs', () => {
  const props = { ...defaults, draftPending: true, busy: 'Saving', syncPaused: true };
  const tree = Statusbar(props);
  assert.equal(tree.type, 'footer');
  assert.equal(tree.props.className, 'app-footer studio-statusbar');
  assert.deepEqual(tree.props.children.map(child => child.type), ['span', 'span', 'span']);
  assert.equal(tree.props.children[0].props.className, 'save-state');
  const status = nodes(tree).find(node => node.type === 'test-action-status');
  assert.deepEqual(status.props, { store: props.actionStatus, identity: props.statusIdentity, draftPending: true, busy: 'Saving', viewDirtyRef: props.viewDirty, online: true, footer: true, syncPaused: true });
  assert.match(text(tree), /UCSC reference data · source evidence mapped to working copies · Schematic/);
  assert.match(text(tree), /chr11/);
  assert.ok(text(tree).includes((1234).toLocaleString()));
});

test('production statusbar delegates sync, retry and conflict callbacks without controller ownership', () => {
  const calls = [], toggle = () => calls.push('toggle'), retry = () => calls.push('retry'), review = () => calls.push('review');
  for (const retryState of ['exhausted', 'permanent']) {
    const tree = Statusbar({ ...defaults, retryState, onToggleSync: toggle, onRetry: retry, onReviewRejected: review });
    const buttons = nodes(tree).filter(node => node.type === 'button');
    assert.equal(buttons.length, 2);
    assert.equal(buttons[0].props.onClick, toggle);
    assert.equal(buttons[1].props.onClick, retryState === 'exhausted' ? retry : review);
    buttons[1].props.onClick();
  }
  assert.deepEqual(calls, ['retry', 'review']);
  const disabled = nodes(Statusbar({ ...defaults, canToggleSync: false, syncPaused: true, syncError: 'Storage denied' }));
  assert.equal(disabled.find(node => node.type === 'button').props.disabled, true);
  assert.equal(text(disabled.find(node => node.type === 'button')), 'Resume syncing');
  assert.equal(text(disabled.find(node => node.props?.role === 'alert')), 'Storage denied');
});

test('production statusbar retains retry copy and source disclosure for every presentation state', () => {
  for (const [retryState, expected] of [['waiting', 'Automatic save retry 2/3 in 2s'], ['retrying', 'Automatic save retry 1/3'], ['exhausted', 'Automatic save retries exhausted; draft retained. Use Retry pending saves to try again.'], ['permanent', 'Automatic save retry stopped; review the retained operation.']]) {
    const tree = Statusbar({ ...defaults, retryState, retryAttempt: 1, retryNextDelay: 2000 });
    assert.equal(text(nodes(tree).find(node => node.props?.role === 'status')), expected);
  }
  for (const [extra, expected] of [[{ source: 'SIMULATED', unknownSequence: true }, 'SIMULATED · unknown sequence shown as N'], [{ source: 'SIMULATED' }, 'SIMULATED · synthetic sequence'], [{ genome: 'custom' }, 'Project sequence · custom coordinates']]) {
    assert.ok(text(Statusbar({ ...defaults, ...extra })).includes(expected));
  }
  for (const retryState of [null, undefined, 'idle']) assert.equal(nodes(Statusbar({ ...defaults, retryState })).filter(node => node.props?.role === 'status').length, 0);
});

test('App retains render-time retry identity filtering and live ref callback lookup', async () => {
  const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /retryState=\{recoveryRetryStatus\?\.workspaceId===work\.id&&recoveryRetryStatus\?\.userId===user\.id\?recoveryRetryStatus\.status:null\}/);
  assert.match(app, /onRetry=\{\(\)=>recoveryRetry\.current\?\.controller\.start\(\)\}/);
  assert.match(app, /statusIdentity=\{statusIdentity\.current\}/);
  assert.match(app, /onToggleSync=\{\(\)=>setSyncPaused\(syncIdentity,!syncPause\.paused\)\}/);
  assert.doesNotMatch(source, /useState|useEffect|recoveryRetry\.current|setSyncPaused\(/);
});
