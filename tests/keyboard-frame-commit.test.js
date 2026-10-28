import test from 'node:test';import assert from 'node:assert/strict';import {commitKeyboardFrame} from '../src/keyboard-frame-commit.js';
test('a retired scene committer cannot fall back into a DOM update',()=>{let calls=0;assert.equal(commitKeyboardFrame(()=>calls++,()=>undefined),undefined);assert.equal(calls,0);});
test('keyboard commit propagates an updater failure without repeating it',()=>{let calls=0;const failure=Error('Original update failed');assert.throws(()=>commitKeyboardFrame(()=>{calls++;throw failure;},callback=>callback()),error=>error===failure);assert.equal(calls,1);});
test('no-Canvas keyboard context executes the single DOM update once without importing a scene',()=>{let calls=0;assert.equal(commitKeyboardFrame(()=>++calls),1);assert.equal(calls,1);});
