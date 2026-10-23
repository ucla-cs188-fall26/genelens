import test from 'node:test';
import assert from 'node:assert/strict';
import {createOwnedEvidenceCache} from '../src/evidence-owned-cache.js';
import {ownedFixture,zeroResource} from './helpers/evidence-owned-fixture.js';

test('exact disabled-source eviction never drops a prefix neighbor, untagged legacy entry or active fork',()=>{
 const f=ownedFixture(),cache=createOwnedEvidenceCache({...f,maxEntries:4,maxBytes:10000}),one=f.fund('one'),two=f.fund('two'),legacy=f.fund('legacy');let active;
 try{cache.setOwned('tile-one',one.snapshot,one.ownership,'source:v1');cache.setOwned('tile-two',two.snapshot,two.ownership,'source:v1:other');cache.setOwned('legacy',legacy.snapshot,legacy.ownership);active=cache.forkOwnership('tile-one');for(const data of [one,two,legacy])data.ownership.release();
  cache.retainSourceKeys(['source:v1:other']);assert.equal(cache.peek('tile-one'),undefined);assert.equal(cache.peek('tile-two'),two.snapshot);assert.equal(cache.peek('legacy'),legacy.snapshot);assert.equal(f.ledger.diagnostics().used.retainedBytes,300);
  active.release();assert.equal(f.ledger.diagnostics().used.retainedBytes,200);cache.retainSourceKeys([]);assert.equal(cache.peek('tile-two'),undefined);assert.equal(cache.peek('legacy'),legacy.snapshot);assert.equal(f.ledger.diagnostics().used.retainedBytes,100);
 }finally{active?.release();for(const data of [one,two,legacy])data.ownership.release();cache.dispose();f.ledger.dispose();assert.deepEqual(f.ledger.diagnostics().used,zeroResource);}
});

test('same tile replacement retags exactly and eviction/refusal cannot leave stale source ownership',()=>{
 const f=ownedFixture(),cache=createOwnedEvidenceCache({...f,maxEntries:1,maxBytes:10000}),one=f.fund('one'),two=f.fund('two'),three=f.fund('three');
 try{cache.setOwned('same-tile',one.snapshot,one.ownership,'old');one.ownership.release();cache.setOwned('same-tile',two.snapshot,two.ownership,'new');two.ownership.release();cache.retainSourceKeys(['new']);assert.equal(cache.peek('same-tile'),two.snapshot);assert.equal(f.ledger.diagnostics().used.retainedBytes,200,'third independent producer still holds its original pin');
  cache.setOwned('another-tile',three.snapshot,three.ownership,'third');three.ownership.release();cache.retainSourceKeys(['new']);assert.equal(cache.peek('same-tile'),undefined);assert.equal(cache.peek('another-tile'),undefined);assert.deepEqual(f.ledger.diagnostics().used,zeroResource);
 }finally{for(const data of [one,two,three])data.ownership.release();cache.dispose();f.ledger.dispose();}
});

test('invalid or accessor source lists reject atomically before any ownership release',()=>{
 const f=ownedFixture(),cache=createOwnedEvidenceCache({...f,maxEntries:2,maxBytes:10000}),data=f.fund('data');
 try{cache.setOwned('tile',data.snapshot,data.ownership,'source');data.ownership.release();let accessed=0;const accessor=['source'];Object.defineProperty(accessor,'0',{get(){accessed++;return 'source';}});
  for(const keys of [null,new Set(),['source',null],[''],new Array(1),accessor]){assert.throws(()=>cache.retainSourceKeys(keys),TypeError);assert.equal(cache.peek('tile'),data.snapshot);assert.equal(f.ledger.diagnostics().used.retainedBytes,100);}
  assert.equal(accessed,0);const pin=cache.forkOwnership('tile');try{assert.throws(()=>cache.setOwned('tile',data.snapshot,pin,''),TypeError);}finally{pin.release();}
 }finally{data.ownership.release();cache.dispose();f.ledger.dispose();assert.deepEqual(f.ledger.diagnostics().used,zeroResource);}
});
