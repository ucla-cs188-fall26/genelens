import test from 'node:test';
import assert from 'node:assert/strict';
import {TUTORIAL_GOALS,normalizeTutorialProfile,tutorialSetup,tutorialSteps,tutorialStorageKey,readTutorialProfile,saveTutorialProfile,mayOfferTutorial} from '../shared/adaptive-tutorial.js';
import {assertLocalPresentationIdle} from '../src/use-layout-preferences.js';

test('tutorial profile rejects unknown goals and scientific fields and preserves explicit layouts',()=>{
  const profile=normalizeTutorialProfile({level:'advanced',goals:['edit','bogus','edit','variants'],layout:'studio',sample:'invented',tracks:['x'],sequence:'AAA'});
  assert.deepEqual(profile,{version:1,level:'advanced',goals:['edit','variants'],layout:'studio',status:'started'});
  assert.equal(normalizeTutorialProfile({layout:'automatic'}).layout,'keep');
});
test('every goal produces a guide and strictly local setup with no default layout change',()=>{
  for(const {id} of TUTORIAL_GOALS)for(const level of ['beginner','intermediate','advanced']){
    const profile={goals:[id],level};const setup=tutorialSetup(profile);
    assert.deepEqual(Object.keys(setup).sort(),['automationOpen','dockOpen','hintOpen','layout','menuOpen','panel'].sort());
    assert.equal(setup.layout,null);assert.equal(setup.panel,'explore');
    assert.ok(tutorialSteps(profile).some(step=>step.goal===id));
  }
  assert.equal(tutorialSetup({layout:'immersive'}).layout,'immersive');
  assert.ok(tutorialSteps({goals:['edit'],level:'beginner'}).some(step=>step.id==='orientation'));
  assert.ok(!tutorialSteps({goals:['edit'],level:'advanced'}).some(step=>step.id==='orientation'));
});
test('preferences are local and isolated by user; unavailable and corrupt storage are explicit',()=>{
  const data=new Map(),storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
  assert.equal(tutorialStorageKey(null),null);
  assert.equal(saveTutorialProfile(storage,'a',{goals:['design'],status:'completed'}).saved,true);
  assert.equal(readTutorialProfile(storage,'a').profile.status,'completed');
  assert.equal(readTutorialProfile(storage,'b').profile,null);
  data.set(tutorialStorageKey('a'),'{');assert.match(readTutorialProfile(storage,'a').error,/could not be restored/);
  assert.match(saveTutorialProfile({setItem(){throw new Error('quota');}},'a',{}).error,/session only/);
  assert.equal(saveTutorialProfile(storage,null,{}).saved,false);
});
test('welcome never auto-opens for existing users or when input ownership is active',()=>{
  assert.equal(mayOfferTutorial(),false);
  assert.equal(mayOfferTutorial({existingUser:false}),true);
  for(const key of ['inputActive','gestureActive','composing','dialogOpen'])assert.equal(mayOfferTutorial({existingUser:false,[key]:true}),false);
  assert.equal(mayOfferTutorial({existingUser:false,profile:{status:'skipped'}}),false);
});
test('whole local setup is rejected before mutation during pointers, composition or a queued layout',()=>{
  for(const busy of [{pointerCount:1},{composing:true},{pendingLayout:true}]){
    let applied=false;
    assert.throws(()=>{assertLocalPresentationIdle(busy);applied=true;},/apply setup again/);
    assert.equal(applied,false);
  }
  assert.doesNotThrow(()=>assertLocalPresentationIdle());
});
