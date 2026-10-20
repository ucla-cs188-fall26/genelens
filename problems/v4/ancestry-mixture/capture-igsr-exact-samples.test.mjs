import test from 'node:test';
import assert from 'node:assert/strict';
import {captureIgsrExactSamples} from './capture-igsr-exact-samples.mjs';

test('capture refuses arbitrary or ambiguous output leaves before any transport',async()=>{
 let calls=0;const fetchImpl=async()=>{calls++;throw Error('Must not fetch');};
 for(const name of [undefined,null,'../igsr-exact-x','igsr-exact-x/child','D:/igsr-exact-x','igsr-exact-x\n','igsr-exact-','igsr-exact-'+'x'.repeat(81)])await assert.rejects(captureIgsrExactSamples(name,{fetchImpl}),/fresh igsr-exact capture name/);
 assert.equal(calls,0);
});

test('capture requires explicit transport before archive access',async()=>{
 await assert.rejects(captureIgsrExactSamples('igsr-exact-generated-denial'),/Explicit metadata transport/);
});
