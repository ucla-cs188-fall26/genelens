import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './helpers/modal-focus-fixture.js';

test('return barrier settles after explicit child focus wins the early-return branch',async()=>{
 const f=fixture(),layer=f.acquire();
 layer.release();f.detach(f.element);
 const pending=f.manager.waitForReturn();let settled=false;
 pending.then(()=>{settled=true;});
 f.fallback.focus();await Promise.resolve();assert.equal(settled,false);
 f.flush();await pending;
 assert.equal(settled,true);assert.equal(f.doc.activeElement,f.fallback);
 assert.equal(f.manager.waitForReturn(),null);
});

test('throwing return focus preserves the original failure but settles the readiness barrier',async()=>{
 const f=fixture(),layer=f.acquire(),failure=new Error('focus fixture failure');
 layer.release();f.detach(f.element);
 const pending=f.manager.waitForReturn();let settled=false;
 pending.then(()=>{settled=true;});
 f.opener.focus=()=>{throw failure;};
 assert.throws(()=>f.flush(),error=>error===failure);
 await pending;assert.equal(settled,true);
 assert.equal(f.manager.waitForReturn(),null);
});

test('aborting one barrier waiter removes its listener without cancelling legitimate modal return',async()=>{
 const f=fixture(),layer=f.acquire(),controller=new AbortController();
 layer.release();f.detach(f.element);
 const signal=controller.signal,attached=new Set();
 const add=signal.addEventListener.bind(signal),remove=signal.removeEventListener.bind(signal);
 signal.addEventListener=(type,fn,options)=>{if(type==='abort')attached.add(fn);return add(type,fn,options);};
 signal.removeEventListener=(type,fn,options)=>{if(type==='abort')attached.delete(fn);return remove(type,fn,options);};
 const cancelled=f.manager.waitForReturn(signal),survivor=f.manager.waitForReturn();
 assert.equal(attached.size,1);controller.abort();await cancelled;
 assert.equal(attached.size,0);assert.equal(f.doc.activeElement,f.doc.body);
 f.flush();await survivor;assert.equal(f.doc.activeElement,f.opener);
 assert.equal(attached.size,0);assert.equal(f.manager.waitForReturn(signal),null);
});
