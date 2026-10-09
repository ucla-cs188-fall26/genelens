import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialState, applyAction, replay, mapSelectionAfterEdit } from '../shared/model.js';
const loaded = () => applyAction(initialState(), { id: 'load', type: 'load', payload: { sequence: 'AACCGGTT', genome: 'custom', chrom: 'construct', start: 0, source: 'Custom sequence' } });
test('explicit interval sets sort disjoint exact anchors and preserve strand/segment identity', () => {
  const state = applyAction(loaded(), { type: 'selection', payload: { kind: 'interval-set', strand: '-', intervals: [{ start: 5, end: 7 }, { start: 1, end: 3 }] } });
  assert.equal(state.selection.kind, 'interval-set'); assert.equal(state.selection.start, undefined);
  assert.deepEqual(state.selection.intervals.map(interval => [interval.start, interval.end]), [[1,3],[5,7]]);
  assert.ok(state.selection.intervals.every(interval => interval.strand === '-' && interval.revision === 'load' && interval.segments[0].id === 'load:source'));
  assert.throws(() => applyAction(state, { type: 'selection', payload: { kind: 'interval-set', intervals: [{ start: 0, end: 3 }, { start: 2, end: 4 }] } }), /overlap/);
  assert.throws(() => applyAction(state, { type: 'selection', payload: { kind: 'interval-set', intervals: [{ start: 7, end: 9 }] } }), /exact loaded/);
  assert.throws(() => applyAction(state, { type: 'selection', payload: { kind: 'interval-set', intervals: [] } }), /1–100/);
});
const card = { key: 'record-1', record: { id: 'record-1', name: 'Peak', value: -2, details: { source: 'Synthetic fixture' } }, position: [1,2,3], assembly: 'custom', chrom: 'construct' };
test('pinned card snapshots are replayable immutable presentation metadata', () => {
  const initial = loaded(), event = { id: 'pin', type: 'view', payload: { pinnedCards: [card] } };
  const state = replay(initial, [event]);
  assert.deepEqual(state.view.pinnedCards, [card]);
  state.view.pinnedCards[0].record.details.source = 'modified';
  assert.equal(card.record.details.source, 'Synthetic fixture');
  assert.deepEqual(replay(initial, [event, { type: 'view', payload: { pinnedCards: [] } }]).view.pinnedCards, []);
});
test('pinned snapshots reject oversized, non-JSON and unsafe records', () => {
  const save = cards => applyAction(loaded(), { type: 'view', payload: { pinnedCards: cards } });
  assert.throws(() => save(Array.from({ length: 11 }, (_, index) => ({ ...card, key: String(index) }))), /10/);
  assert.throws(() => save([card, card]), /distinct/);
  assert.throws(() => save([{ ...card, position: [NaN,0,0] }]), /finite/);
  assert.throws(() => save([{ ...card, record: { data: Array(201).fill(1) } }]), /bounded/);
  assert.throws(() => save([{ ...card, record: JSON.parse('{"__proto__":{"value":1}}') }]), /key/);
  assert.throws(() => save([{ ...card, record: { a: 'x'.repeat(8000), b: 'x'.repeat(8000), c: 'x'.repeat(8000) } }]), /16 KB/);
});
test('selected interval sets follow source identities after edits and clear when another locus loads', () => {
  let state=applyAction(loaded(),{type:'selection',payload:{kind:'interval-set',intervals:[{start:1,end:3},{start:5,end:7}],strand:'+'}});
  state=applyAction(state,{id:'prepend',type:'edit',payload:{start:0,end:0,sequence:'TT'}});
  assert.deepEqual(state.selection.intervals.map(interval=>[interval.start,interval.end]),[[3,5],[7,9]]);
  assert.equal(state.selection.revision,'prepend');
  state=applyAction(state,{id:'delete-selected',type:'edit',payload:{start:3,end:5,sequence:''}});
  assert.deepEqual(state.selection.intervals.map(interval=>[interval.start,interval.end]),[[5,7]]);
  state=applyAction(state,{id:'other',type:'load',payload:{sequence:'AC',genome:'custom',chrom:'other',start:0}});
  assert.equal(state.selection,null);
});
test('selected boundary follows its attached base and clears when that base is deleted', () => {
  let state=applyAction(loaded(),{type:'selection',payload:{kind:'boundary',boundary:2,start:2,end:2}});
  state=applyAction(state,{id:'prepend',type:'edit',payload:{start:0,end:0,sequence:'T'}});
  assert.equal(state.selection.boundary,3);
  state=applyAction(state,{id:'delete',type:'edit',payload:{start:2,end:3,sequence:''}});
  assert.equal(state.selection,null);
});
test('local selection mapping is independent of the document collaborator selection', () => {
  const state=applyAction(loaded(),{type:'selection',payload:{kind:'interval',start:5,end:7}});
  const mapped=mapSelectionAfterEdit({kind:'interval',start:1,end:3},state,{id:'remote',type:'edit',payload:{start:0,end:0,sequence:'TT'}});
  assert.deepEqual([mapped.start,mapped.end],[3,5]);
  assert.deepEqual([state.selection.start,state.selection.end],[5,7]);
});
test('presentation actions preserve genomic data references without mutating prior state', () => {
  const state=loaded();state.tracks=[{id:'genes',features:[{start:0,end:2}]}];
  const view=applyAction(state,{type:'view',payload:{center:3,span:12,rotation:1}});
  assert.equal(view.tracks,state.tracks);assert.equal(view.annotations,state.annotations);assert.notEqual(view.view,state.view);assert.equal(state.view.rotation,0);
  const selected=applyAction(state,{type:'selection',payload:{kind:'interval',start:0,end:2}});
  assert.equal(selected.tracks,state.tracks);assert.equal(selected.sequenceRevision,state.sequenceRevision);assert.equal(state.selection,null);
  const overlay=applyAction(state,{type:'overlay',payload:{key:'genes',enabled:false}});
  assert.equal(overlay.tracks,state.tracks);assert.notEqual(overlay.overlays,state.overlays);assert.equal(state.overlays.genes,true);assert.equal(overlay.overlays.genes,false);
});
