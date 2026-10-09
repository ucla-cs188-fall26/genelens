import test from 'node:test';import assert from 'node:assert/strict';
import {declaredSignalUnits,signalScaleGroups,validateSharedSignalScale} from '../shared/shared-signal-scale.js';
test('groups explicit identical units only, never guesses units from track names',()=>{
  const tracks=[{id:'a',units:'CPM'},{id:'b',metadata:{units:'CPM'}},{id:'c',units:'RPM'},{id:'d',name:'CPM'},{id:'e',units:'unknown'},{id:'f',units:'unknown'},{id:'g',units:'arbitrary units'},{id:'h',units:'arbitrary units'}];assert.deepEqual(signalScaleGroups(tracks).map(group=>[group.units,group.tracks.map(track=>track.id)]),[['CPM',['a','b']]]);assert.equal(declaredSignalUnits({units:'a.u.'}),null);
});
test('shared locks validate zero baseline, finite range, unique selection, and compatible units',()=>{
  const tracks=[{id:'a',units:'CPM'},{id:'b',units:'CPM'}];assert.deepEqual(validateSharedSignalScale(tracks,[-2,8]),{units:'CPM',trackIds:['a','b'],scaleLock:[-2,8]});assert.equal(validateSharedSignalScale(tracks,null).scaleLock,null);
  for(const scale of [[1,2],[-2,-1],[0,0],[0,Infinity],['0',1]])assert.throws(()=>validateSharedSignalScale(tracks,scale),/finite increasing/);
  assert.throws(()=>validateSharedSignalScale([tracks[0],{id:'b',units:'RPM'}],[0,1]),/identical/);assert.throws(()=>validateSharedSignalScale([tracks[0],tracks[0]],[0,1]),/distinct/);
});
