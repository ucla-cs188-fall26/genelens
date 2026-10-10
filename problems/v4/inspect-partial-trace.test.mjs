import test from 'node:test';
import assert from 'node:assert/strict';
import {tracePrefix} from './inspect-partial-trace.mjs';

test('only complete objects survive every truncation boundary', () => {
  const objects = [{name:'quoted " } ] \\ text', args:{nested:[1,{x:true}]}}, {name:'second', ts:42}];
  const first = JSON.stringify(objects[0]), second = JSON.stringify(objects[1]);
  const header = '{"traceEvents":[';
  const source = header + first + ',\n' + second;
  for (let end = header.length; end <= source.length; end++) {
    const expected = end < header.length + first.length ? [] : end < source.length ? [objects[0]] : objects;
    assert.deepEqual(tracePrefix(source.slice(0,end)), expected, `boundary ${end}`);
  }
  assert.deepEqual(tracePrefix(source + '],"metadata":{}}'), objects);
  assert.deepEqual(tracePrefix(source + ',\n'), objects);
});
test('malformed complete events and unexpected headers fail closed', () => {
  assert.throws(() => tracePrefix('{"wrong":[]}'));
  assert.throws(() => tracePrefix('{"traceEvents":[{"bad":}'));
  assert.throws(() => tracePrefix('{"traceEvents":[{} {}'));
});
