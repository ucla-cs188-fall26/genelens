import test from 'node:test';
import assert from 'node:assert/strict';
import {parseBoundedFiniteJSON as parse} from '../shared/evidence-progress-wire.js';

test('strict evidence JSON keeps native values and refuses what native parsing allows',()=>{
 assert.deepEqual(parse(' {"a" : [ true , null , 1e308 , "x" ] } '),{a:[true,null,1e308,'x']});
 assert.equal(parse('[1e-999]')[0],0);
 assert.throws(()=>parse('{"a":1,"a":2}'),/Duplicate JSON key/);
 assert.throws(()=>parse('{"\u0061":1,"a":2}'),/Duplicate JSON key/);
 for(const text of ['[1e999]','[-1e999]','[1E400]','['+'9'.repeat(400)+']'])assert.throws(()=>parse(text),/Nonfinite/);
 assert.throws(()=>parse('['.repeat(66)+']'.repeat(66)),/nesting bound/);
 for(const text of ['[01]','[1-2]','[1,]','tru','[1] x'])assert.throws(()=>parse(text));
});
