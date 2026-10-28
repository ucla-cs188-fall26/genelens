import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {tutorialSteps,tutorialSetup,normalizeTutorialProfile,TUTORIAL_VERSION} from '../shared/adaptive-tutorial.js';

// Actual pure tutorial generator. No app, transport, geometry, or timing claim.
for(const level of ['beginner','intermediate','advanced'])test(`${level} annotation guide explains inspection framing and count domains`,()=>{
 const steps=tutorialSteps({level,goals:['annotate']}),manage=steps.find(step=>step.id==='annotate-3');
 assert.equal(manage.title,'Manage saved notes');
 assert.match(manage.body,/inspect a saved annotation without changing camera framing/i);
 assert.match(manage.body,/marker, text label or list record normally/i);
 assert.match(manage.body,/Focus button/);
 assert.match(manage.body,/hold Ctrl while choosing a record/);
 assert.match(manage.body,/deliberately want to frame its source/);
 assert.match(manage.body,/annotations overlapping the current locus, not necessarily objects visible through the camera/);
 assert.match(manage.body,/Markers and text labels are separate/);
 assert.match(manage.body,/crowded labels can be collapsed while saved records remain available/);
 assert.match(manage.body,/Open all locus annotations opens Project annotations/);
 assert.match(manage.body,/other loci and annotation types/);
 assert.match(manage.body,/Missing text labels do not mean saved notes were deleted/);
 // Existing recovery/ownership distinctions remain in this same historical step.
 for(const phrase of ['Include deleted targets and notes','Restore at current selection','Escape does not undo a saved annotation','separate Remove freeform annotation controls'])assert.ok(manage.body.includes(phrase));
 assert.deepEqual(steps.filter(step=>step.goal==='annotate').map(step=>step.id),Array.from({length:7},(_,index)=>`annotate-${index}`));
});

test('guidance names actual controls without changing setup profiles or goal ordering',async()=>{
 const [app,manager,card,chooser]=await Promise.all(['App.jsx','AnnotationManager.jsx','SceneAnnotations.jsx','SceneOverflowChoice.jsx'].map(name=>readFile(new URL(`../src/${name}`,import.meta.url),'utf8')));
 assert.ok(app.includes('Open all locus annotations'));assert.ok(manager.includes('aria-label="Project annotations"'));assert.ok(card.includes("?'Open chromosome':'Focus'"));assert.ok(chooser.includes('framingGestureLabel()'));assert.ok(chooser.includes('frames its verified source; explicit Frame is also available in the Inspector.'));
 const profile=Object.freeze(normalizeTutorialProfile({version:1,level:'advanced',goals:['annotate','explore'],layout:'keep',status:'completed'})),before=structuredClone(profile),setup=tutorialSetup(profile);
 tutorialSteps(profile);assert.deepEqual(profile,before);assert.equal(TUTORIAL_VERSION,1);
 assert.deepEqual(setup,{layout:null,panel:'explore',dockOpen:true,menuOpen:true,automationOpen:false,hintOpen:false});
 const steps=tutorialSteps(profile);assert.ok(steps.findIndex(step=>step.id==='annotate-6')<steps.findIndex(step=>step.id==='explore-0'));assert.equal(steps.at(-1).id,'continuity');
});
