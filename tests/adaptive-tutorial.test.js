import test from 'node:test';
import assert from 'node:assert/strict';
import {TUTORIAL_GOALS,normalizeTutorialProfile,tutorialSetup,tutorialSteps,tutorialStorageKey,readTutorialProfile,saveTutorialProfile,mayOfferTutorial} from '../shared/adaptive-tutorial.js';
import {assertLocalPresentationIdle} from '../src/use-layout-preferences.js';
import {readFile} from 'node:fs/promises';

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
test('beginner orientation distinguishes blank navigation from visible DNA and captured selection without changing tools',()=>{
  const orientation=tutorialSteps({level:'beginner',goals:['annotate']}).find(step=>step.id==='orientation');
  assert.match(orientation.body,/Outside active annotation placement, drag empty space to rotate; drag visible DNA to select bases/);
  assert.match(orientation.body,/including while Select DNA in 3D is active/);
  assert.match(orientation.body,/captured DNA selection can continue beyond the visible molecule/);
  assert.equal('interactionMode'in tutorialSetup({level:'beginner',goals:['annotate']}),false);
});
test('configuration explains the existing save actions and temporary reset/choice edits',async()=>{
  const source=await readFile(new URL('../src/AdaptiveTutorial.jsx',import.meta.url),'utf8');
  assert.match(source,/Apply setup and start guide, Read guide without applying setup, or Skip tutorial saves your choices/);
  assert.match(source,/Choice edits and Reset tutorial choices are temporary until one of those actions; closing alone does not save them/);
});

test('version-one saved profiles and original seven goal step identities remain valid after additive guidance',()=>{
 const original=['explore','annotate','edit','variants','design','proteins','research'],counts={explore:2,annotate:2,edit:3,variants:2,design:2,proteins:2,research:2};
 const profile=normalizeTutorialProfile({version:1,level:'advanced',goals:original,layout:'keep',status:'completed'});assert.equal(profile.version,1);assert.deepEqual(profile.goals,original);assert.equal(profile.status,'completed');for(const goal of original){const ids=tutorialSteps({level:'advanced',goals:[goal]}).filter(step=>step.goal===goal).map(step=>step.id);assert.deepEqual(ids.slice(0,counts[goal]),Array.from({length:counts[goal]},(_,index)=>`${goal}-${index}`));}assert.ok(TUTORIAL_GOALS.some(goal=>goal.id==='pretrained'));
 const saved=new Map([[tutorialStorageKey('existing-user'),JSON.stringify(profile)]]),storage={getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value)};assert.deepEqual(readTutorialProfile(storage,'existing-user'),{profile,error:null});assert.equal(saveTutorialProfile(storage,'new-user',{...profile,goals:['pretrained']}).saved,true);assert.deepEqual(readTutorialProfile(storage,'new-user').profile.goals,['pretrained']);assert.deepEqual(readTutorialProfile(storage,'existing-user').profile.goals,original);
});

test('pretrained chat goal is explicit, server-scoped and strictly nonexecuting at every experience level',()=>{
 for(const level of ['beginner','intermediate','advanced']){const steps=tutorialSteps({level,goals:['pretrained']}),body=steps.map(step=>step.body).join(' ');assert.match(body,/Inverse design lab/);assert.match(body,/No training is required/);assert.match(body,/Run pretrained model/);assert.match(body,/server/);assert.match(body,/public Hugging Face weights/);assert.match(body,/otherwise CPU/);assert.match(body,/five-minute limit/);assert.match(body,/not DNA design validators/);assert.match(body,/does not train, run, download weights or change scientific preferences/);assert.deepEqual(tutorialSetup({level,goals:['pretrained']}),{layout:null,panel:'explore',dockOpen:false,menuOpen:false,automationOpen:false,hintOpen:level==='beginner'});}
});

test('annotation guide distinguishes unsaved cancellation, pending Save and unconfirmed original-operation recovery',()=>{
 const body=tutorialSteps({goals:['annotate'],level:'intermediate'}).map(step=>step.body).join(' ');assert.match(body,/Escape cancels an unsaved placement, not an issued save/);assert.match(body,/navigation completion alone never saves/);assert.match(body,/unconfirmed.*may still complete or be retained locally/);assert.match(body,/do not place a second copy/);assert.match(body,/Manage annotations/);assert.match(body,/Include deleted targets and notes/);assert.match(body,/Restore at current selection/);assert.match(body,/separate Remove freeform annotation controls/);
});

test('annotation recovery guidance is append-only and names the actual original-operation destination',async()=>{
 const menu=await readFile(new URL('../src/WorkspaceMenubar.jsx',import.meta.url),'utf8'),dialog=await readFile(new URL('../src/RecoveryConflictDialog.jsx',import.meta.url),'utf8'),original=await readFile(new URL('../src/OriginalOperationRecovery.jsx',import.meta.url),'utf8');
 assert.match(menu,/Review edit conflicts/);assert.match(dialog,/title="Preserved edit proposals"/);assert.match(original,/Original save operations/);assert.match(original,/Resume syncing original operations/);assert.match(original,/Retry original operations/);
 for(const level of ['beginner','intermediate','advanced']){
  const steps=tutorialSteps({level,goals:['annotate']}).filter(step=>step.goal==='annotate');
  assert.deepEqual(steps.slice(0,4).map(step=>[step.id,step.title]),[['annotate-0','Choose a target'],['annotate-1','Place a note'],['annotate-2','Finish or recover a highlight'],['annotate-3','Manage saved notes']]);
  assert.deepEqual(steps.slice(4).map(step=>step.id),['annotate-4','annotate-5','annotate-6']);
  const body=steps.slice(4).map(step=>step.body).join(' ');
  for(const label of ['Edit > Review edit conflicts','Preserved edit proposals','Original save operations','Resume syncing original operations','Retry original operations'])assert.ok(body.includes(label));
  assert.match(body,/Outcome unknown.*not proof that nothing was saved/);assert.match(body,/Copy the original reference/);assert.match(body,/do not recreate the same annotation/);assert.match(body,/issued requests are not cancelled and may still complete/);assert.match(body,/genuinely new target or recipe is a new intent/);assert.match(body,/session-only preparation may not survive reload/);
 }
 assert.ok(!tutorialSteps({level:'advanced',goals:['explore']}).some(step=>step.goal==='annotate'));
});

test('retained target guidance matches actual viewport and locus preparation controls',async()=>{
 const overlay=await readFile(new URL('../src/AnnotationOverlay.jsx',import.meta.url),'utf8'),numeric=await readFile(new URL('../src/NumericSketchTools.jsx',import.meta.url),'utf8');
 const body=tutorialSteps({level:'advanced',goals:['annotate']}).find(step=>step.id==='annotate-6').body;
 for(const label of ['Save for original viewport','Save original stroke']){assert.ok(overlay.includes(label));assert.ok(body.includes(label));}
 assert.ok(numeric.includes('Use these points at the current target'));assert.match(body,/Use these points at the current target/);assert.match(body,/view-bound ink, not genomic intervals/);assert.match(body,/original assembly, chromosome, view, center and span/);assert.match(body,/working-sequence coordinates and strand/);assert.match(body,/does not relocate ink/);
});

test('ancestry and custom motif guidance remains append-only and uses actual explicit tool actions',async()=>{
 const examples=await readFile(new URL('../shared/examples.js',import.meta.url),'utf8'),optimization=await readFile(new URL('../src/OptimizationPanel.jsx',import.meta.url),'utf8'),automatic=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8');
 for(const level of ['beginner','intermediate','advanced']){
  const variants=tutorialSteps({level,goals:['variants']}).filter(step=>step.goal==='variants');
  assert.deepEqual(variants.map(step=>[step.id,step.title]),[['variants-0','Import declared variant data'],['variants-1','Choose the interpretation'],['variants-2','Prepare and run deliberately']]);
  for(const label of ['Genetic ancestry classifier','Ancestry estimation']){assert.ok(examples.includes(label));assert.ok(variants[1].body.includes(label));}
  for(const label of ['Use recognized classifier genotypes','Use recognized genotypes and panel','Run optimization']){assert.ok(optimization.includes(label));assert.ok(variants[2].body.includes(label));}
  assert.match(variants[1].body,/not ancestry percentages/);assert.match(variants[2].body,/does not run the analysis/);assert.match(variants[2].body,/Missing calls remain unknown/);
  const edits=tutorialSteps({level,goals:['edit']}).filter(step=>step.goal==='edit');assert.deepEqual(edits.slice(0,3).map(step=>[step.id,step.title]),[['edit-0','Resolve the editing target'],['edit-1','Edit and inspect'],['edit-2','Check saving and history']]);assert.equal(edits[3].id,'edit-3');assert.equal(edits[3].title,'Choose a motif model for custom DNA');
  assert.ok(automatic.includes('Motif collection'));assert.match(edits[3].body,/compatible Motif collection/);assert.match(edits[3].body,/not measured binding/);assert.match(edits[3].body,/not evidence of zero sites/);
  assert.equal(normalizeTutorialProfile({version:1,level,goals:['variants','edit'],status:'completed'}).version,1);assert.equal('collection'in tutorialSetup({level,goals:['variants','edit']}),false);
 }
});
