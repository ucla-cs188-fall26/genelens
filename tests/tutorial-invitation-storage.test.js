import test from 'node:test';
import assert from 'node:assert/strict';
import {tutorialInvitationKey,readTutorialInvitation,saveTutorialInvitation} from '../shared/tutorial-invitation.js';
import {tutorialStorageKey} from '../shared/adaptive-tutorial.js';
test('invitation key is versioned actor-qualified metadata, not tutorial progress',()=>{
 assert.equal(tutorialInvitationKey(''),null);assert.notEqual(tutorialInvitationKey('a'),tutorialInvitationKey('b'));assert.notEqual(tutorialInvitationKey('a'),tutorialStorageKey('a'));assert.match(tutorialInvitationKey('a/b'),/a%2Fb$/);
});
test('only explicit invitation responses roundtrip without accepting progress/completion formats',()=>{
 const map=new Map(),storage={getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value)};
 assert.deepEqual(readTutorialInvitation(storage,'a'),{response:null,error:null});for(const response of ['not-now','opened']){assert.equal(saveTutorialInvitation(storage,'a',response).saved,true);assert.deepEqual(readTutorialInvitation(storage,'a'),{response,error:null});}
 const before=map.get(tutorialInvitationKey('a'));assert.equal(saveTutorialInvitation(storage,'a','completed').saved,false);assert.equal(map.get(tutorialInvitationKey('a')),before);assert.equal(map.has(tutorialStorageKey('a')),false);
 for(const value of ['invalid',JSON.stringify({version:2,response:'opened'}),JSON.stringify({version:1,response:'skipped'})]){map.set(tutorialInvitationKey('a'),value);const read=readTutorialInvitation(storage,'a');assert.equal(read.response,null);assert.match(read.error,/could not be restored/);}
});
test('storage failure never claims durability and does not throw',()=>{
 const storage={getItem(){throw Error('SIMULATED denied');},setItem(){throw Error('SIMULATED denied');}};assert.equal(readTutorialInvitation(storage,'a').response,null);const save=saveTutorialInvitation(storage,'a','not-now');assert.equal(save.saved,false);assert.match(save.error,/session only/);
});
