// Authored source-only during frozen verification. ALL TESTS UNRUN by author.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {selectTutorialGuidance,TUTORIAL_SKILL_STEP_IDS} from './tutorial-skill-guidance.js';
import {TUTORIAL_VERSION,TUTORIAL_GOALS,TUTORIAL_LEVELS,tutorialSteps,tutorialSetup,normalizeTutorialProfile,readTutorialProfile,saveTutorialProfile,tutorialStorageKey} from '../../../shared/adaptive-tutorial.js';

// Model ONLY the proposed metadata integration; production stays untouched.
const proposed=profile=>tutorialSteps(profile).map(step=>{const guidance=selectTutorialGuidance(step.id,profile.level);return {...step,...(guidance?{guidance}:{})};});
const goals=TUTORIAL_GOALS.map(goal=>goal.id),words=text=>text.trim().split(/\s+/).length;
const expectedIds={explore:['explore-0','explore-1','explore-2'],annotate:Array.from({length:7},(_,index)=>`annotate-${index}`),edit:['edit-0','edit-1','edit-2','edit-3'],variants:['variants-0','variants-1','variants-2'],design:['design-0','design-1'],proteins:['proteins-0','proteins-1'],research:['research-0','research-1'],pretrained:['pretrained-0','pretrained-1']};

test('all eight goals have substantive skill guidance and a genuinely shorter advanced visible lead',()=>{
 assert.deepEqual(TUTORIAL_SKILL_STEP_IDS,['explore-1','annotate-1','edit-1','variants-1','design-1','proteins-1','research-0','pretrained-0']);
 assert.deepEqual([...new Set(TUTORIAL_SKILL_STEP_IDS.map(id=>id.slice(0,id.lastIndexOf('-'))))].sort(),[...goals].sort());
 for(const goal of goals){
  const id=TUTORIAL_SKILL_STEP_IDS.find(key=>key.startsWith(goal+'-')),intermediate=selectTutorialGuidance(id,'intermediate'),advanced=selectTutorialGuidance(id,'advanced');
  assert.equal(selectTutorialGuidance(id,'beginner'),null);assert.notEqual(intermediate.lead,advanced.lead,goal);
  assert.equal(intermediate.detailsOpen,true);assert.equal(advanced.detailsOpen,false);
  assert.ok(words(advanced.lead)>=18&&words(advanced.lead)<=42,`${goal}: advanced checklist remains concise`);
  assert.ok(words(advanced.lead)<words(intermediate.lead),`${goal}: advanced must not read a longer lead`);
  for(const item of [intermediate,advanced]){assert.ok(Object.isFrozen(item));assert.doesNotMatch(item.lead,/\b(?:only experts|not for beginners|hide advanced tools|disable capabilities)\b/i);}
 }
 const checks={explore:[/same question/,/Distinct co-located records/],annotate:[/coordinate contract/,/anchor domain/],edit:[/zero-length boundary/,/full replacement preview/],variants:[/question before the tool/,/sample\/build\/markers/],design:[/experiment you intend/,/search caps/],proteins:[/gene name alone/,/residue correspondence/],research:[/manual override/,/immutable run identity/],pretrained:[/separate training section/,/pretrained chat versus base completion/]};
 for(const [goal,patterns] of Object.entries(checks))for(const [index,level] of ['intermediate','advanced'].entries())assert.match(selectTutorialGuidance(TUTORIAL_SKILL_STEP_IDS.find(key=>key.startsWith(goal+'-')),level).lead,patterns[index]);
});

test('all original explanations and recovery distinctions remain verbatim with exact historical IDs and order',()=>{
 assert.equal(TUTORIAL_VERSION,1);
 for(const level of TUTORIAL_LEVELS)for(const goal of goals){
  const profile={level,goals:[goal]},original=tutorialSteps(profile),next=proposed(profile);
  assert.deepEqual(next.filter(step=>step.goal===goal).map(step=>step.id),expectedIds[goal]);
  for(const [index,step] of original.entries()){
   const {guidance,...unchanged}=next[index];assert.deepEqual(unchanged,step,`${level}/${step.id}: original body and identity unchanged`);
   if(level==='beginner'||!TUTORIAL_SKILL_STEP_IDS.includes(step.id))assert.equal(guidance,undefined,'Unoverridden recovery steps stay fully visible, not disclosed');
   else assert.deepEqual(Object.keys(guidance).sort(),['detailsOpen','lead']);
  }
 }
});

test('every goal combination retains count order orientation and continuity without new scientific setup',()=>{
 for(let mask=0;mask<2**goals.length;mask++)for(const level of TUTORIAL_LEVELS){
  const selected=goals.filter((_goal,index)=>mask&(1<<index)),profile={level,goals:selected},baseline=tutorialSteps(profile),next=proposed(profile);
  assert.deepEqual(next.map(step=>step.id),baseline.map(step=>step.id));assert.equal(next.length,baseline.length);
  assert.equal(next.some(step=>step.id==='orientation'),level==='beginner');assert.equal(next.some(step=>step.id==='continuity'),level!=='beginner');
 }
 const reversed={level:'advanced',goals:[...goals].reverse()};assert.deepEqual(proposed(reversed).map(step=>step.id),tutorialSteps(reversed).map(step=>step.id));
});

test('safety-critical claims remain in visible skill leads rather than depending on an optional disclosure',()=>{
 const critical={
  explore:[/Missing coverage is not zero/i,/annotation/i,/measurement/i],
  annotate:[/Escape/,/not cancel issued saves|not an issued save/,/original operation/,/do not create a duplicate/],
  edit:[/boundary.*insert/i,/range.*replac/i,/Missing CDS.*unresolved/,/splice overlap/,/preview/,/reference/i],
  variants:[/sample/i,/Reference DNA is not a personal genotype|reference DNA is not a personal genotype/,/confidence and relative likelihood are not ancestry proportions or genealogy/,/recognized input/,/Run optimization/],
  design:[/genome-wide specificity/,/not experimental validation/,/explicit optimization run/],
  proteins:[/missing CDS.*unresolved/i,/reference|related/i,/provider/,/explicit.*consent/,/submission/],
  research:[/ownership|fields/i,/simulat/i,/not measured data|Input edits do not revise an executed run/],
  pretrained:[/training.*not required|training section only when you actually want to train/,/explicit/,/server/i,/not DNA-design validation/],
 };
 for(const level of ['intermediate','advanced'])for(const goal of goals){const lead=selectTutorialGuidance(TUTORIAL_SKILL_STEP_IDS.find(id=>id.startsWith(goal+'-')),level).lead;for(const pattern of critical[goal])assert.match(lead,pattern,`${level}/${goal}`);}
 for(const level of TUTORIAL_LEVELS){
  const body=proposed({level,goals}).map(step=>step.body).join(' ');
  for(const pattern of [/navigation completion alone never saves/,/Include deleted targets and notes/,/separate Remove freeform annotation controls/,/Outcome unknown/,/issued requests are not cancelled/,/it does not relocate ink/,/not ancestry percentages, ethnicity or genealogy/,/GRCh37/,/Missing calls remain unknown/,/No training is required/,/five-minute limit/,/does not train, run, download weights or change scientific preferences/])assert.match(body,pattern,level);
 }
});

test('unknown IDs levels and beginner produce no disclosure metadata or capability restriction',()=>{
 for(const id of ['orientation','continuity','future-0','constructor','__proto__',null])for(const level of [...TUTORIAL_LEVELS,'expert',undefined])assert.equal(selectTutorialGuidance(id,level),null);
 for(const level of ['beginner','expert',undefined])assert.equal(selectTutorialGuidance('edit-1',level),null);
 assert.ok(Object.isFrozen(TUTORIAL_SKILL_STEP_IDS));assert.throws(()=>TUTORIAL_SKILL_STEP_IDS.push('future-0'),TypeError);
});

test('structured guidance cannot mutate profile local setup persistence or scientific configuration',()=>{
 const profile=Object.freeze(normalizeTutorialProfile({version:1,level:'advanced',goals:['edit','variants','pretrained'],layout:'studio',status:'completed'})),before=structuredClone(profile),setup=tutorialSetup(profile),data=new Map(),storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
 assert.equal(saveTutorialProfile(storage,'actor-A',profile).saved,true);const raw=data.get(tutorialStorageKey('actor-A'));
 const original=Object.freeze(tutorialSteps(profile).map(step=>Object.freeze(step)));for(const step of original)selectTutorialGuidance(step.id,profile.level);
 assert.deepEqual(profile,before);assert.deepEqual(tutorialSetup(profile),setup);assert.deepEqual(Object.keys(setup).sort(),['layout','panel','dockOpen','menuOpen','automationOpen','hintOpen'].sort());
 assert.equal(data.get(tutorialStorageKey('actor-A')),raw);assert.deepEqual(readTutorialProfile(storage,'actor-A').profile,before);assert.equal(readTutorialProfile(storage,'actor-B').profile,null);
});

test('inert integration patch preserves bodies and puts optional details outside the polite live region',async()=>{
 const patch=await readFile(new URL('./integrate-adaptive-tutorial.patch.txt',import.meta.url),'utf8'),baseline=await readFile(new URL('../../../shared/adaptive-tutorial.js',import.meta.url),'utf8'),component=await readFile(new URL('../../../src/AdaptiveTutorial.jsx',import.meta.url),'utf8'),module=await readFile(new URL('./tutorial-skill-guidance.js',import.meta.url),'utf8');
 assert.match(patch,/INERT INTEGRATION ARTIFACT -- UNAPPLIED/);assert.match(patch,/shared\/tutorial-skill-guidance\.js/);assert.match(patch,/id,goal,title,body,\.\.\.\(guidance\?\{guidance\}:\{\}\)/);
 assert.doesNotMatch(patch,/^[-+]export const TUTORIAL_VERSION/m);assert.doesNotMatch(patch,/^[-+].*(?:function tutorialSetup|function saveTutorialProfile|function normalizeTutorialProfile)/m);
 assert.match(component,/<div role="status" aria-live="polite"><p>Step \{step\+1\} of \{steps.length\}<\/p><h3>\{steps\[step\]\?\.title\}<\/h3><p>\{steps\[step\]\?\.body\}<\/p><\/div>/,'Patch targets actual current JSX, not a fabricated renderer');
 assert.match(patch,/\{currentStep\?\.guidance\?\.lead\?\?currentStep\?\.body\}<\/p><\/div>\n\+\s*\{currentStep\?\.guidance&&<details/,'The live region closes before details');
 assert.match(patch,/key=\{`\$\{profile.level\}:\$\{currentStep.id\}`\}/);assert.match(patch,/open=\{currentStep.guidance.detailsOpen\}/);assert.match(patch,/<summary>Detailed explanation and safeguards \(optional\)<\/summary><p>\{currentStep.body\}<\/p>/);
 assert.match(baseline,/steps\.push\(\{id:`\$\{goal\}-\$\{index\}`,goal,title,body\}\)/);
 assert.doesNotMatch(module,/\b(?:fetch|Worker|setTimeout|setInterval|localStorage|sessionStorage|document|window)\s*(?:\(|\.)/);assert.doesNotMatch(module,/^import\s/m);
});
