import test from 'node:test';
import assert from 'node:assert/strict';
import {createModalSession,modalOwnerKey} from '../shared/modal-session.js';
test('modal intents invalidate synchronously even for repeated same-name opens',()=>{
 const session=createModalSession(modalOwnerKey('u','w')),original=session.capture();session.intent();assert.equal(session.isCurrent(original),false);
 const reopened=session.capture();session.intent();assert.equal(session.isCurrent(reopened),false);
 const current=session.capture();session.observeOwner(modalOwnerKey('u','w'));assert.equal(session.isCurrent(current),true);
});
test('account/workspace replacement cannot resurrect an earlier modal session',()=>{
 const session=createModalSession(modalOwnerKey('u','w')),first=session.capture();
 session.observeOwner(modalOwnerKey('u','other'));assert.equal(session.isCurrent(first),false);
 session.observeOwner(modalOwnerKey('u','w'));assert.equal(session.isCurrent(first),false);
 const sameWorkspace=session.capture();session.observeOwner(modalOwnerKey('other-account','w'));assert.equal(session.isCurrent(sameWorkspace),false);
});
