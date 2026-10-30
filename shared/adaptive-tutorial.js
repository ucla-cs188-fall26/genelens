import {selectTutorialGuidance} from './tutorial-skill-guidance.js';
import {readLosslessJSONObject} from './lossless-json-object.js';

export const TUTORIAL_VERSION = 1;
export const TUTORIAL_LEVELS = ['beginner', 'intermediate', 'advanced'];
export const TUTORIAL_GOALS = [
  {id:'explore',label:'Explore loci and evidence'},
  {id:'annotate',label:'Annotate a locus'},
  {id:'edit',label:'Edit DNA and inspect consequences'},
  {id:'variants',label:'Interpret variants and ancestry'},
  {id:'design',label:'Prepare primers or guides'},
  {id:'proteins',label:'Inspect proteins and structures'},
  {id:'research',label:'Use research tools'},
  {id:'pretrained',label:'Use pretrained chat without training'},
];
export function normalizeTutorialProfile(value={}) {
  const profile={version:TUTORIAL_VERSION,level:TUTORIAL_LEVELS.includes(value?.level)?value.level:'beginner',
    goals:[...new Set((Array.isArray(value?.goals)?value.goals:[]).filter(id=>TUTORIAL_GOALS.some(goal=>goal.id===id)))],
    layout:['studio','immersive'].includes(value?.layout)?value.layout:'keep',
    status:['started','completed','skipped'].includes(value?.status)?value.status:'started'};
  // Remove progress before deriving steps: tutorialSteps normalizes its input.
  if(value?.progress){const ids=new Set(tutorialSteps(profile).map(step=>step.id));
    if(ids.has(value.progress.stepId))profile.progress={stepId:value.progress.stepId,
      completedStepIds:[...new Set((Array.isArray(value.progress.completedStepIds)?value.progress.completedStepIds:[]).filter(id=>ids.has(id)))]};}
  return profile;
}
export function tutorialStorageKey(userId) {
  if(typeof userId!=='string'||!userId.trim())return null;
  return `biolens:tutorial:v${TUTORIAL_VERSION}:${encodeURIComponent(userId)}`;
}
export function readTutorialProfile(storage,userId) {
  const key=tutorialStorageKey(userId);
  if(!key)return {profile:null,error:null};
  try {const target=storage??globalThis.localStorage,raw=target.getItem(key);if(raw===null)return {profile:null,error:null};
    try{return {profile:parseStoredTutorial(raw),error:null};}
    catch(error){const recovery={};tutorialRecoveries.set(recovery,{target,key,raw});return {profile:null,error:`Tutorial preferences could not be restored: ${error.message} Original stored text is retained.`,recovery};}}
  catch(error){return {profile:null,error:`Tutorial preferences could not be restored: ${error.message}`};}
}
export function saveTutorialProfile(storage,userId,value) {
  const key=tutorialStorageKey(userId);
  if(!key)return {saved:false,error:'Sign in to remember this tutorial on this device.'};
  try {const target=storage??globalThis.localStorage,current=readTutorialProfile(target,userId);
    if(current.recovery)return {saved:false,error:'Tutorial choices are session only. Review the retained original before explicitly replacing saved preferences.',recovery:current.recovery};
    if(current.error)throw new Error(current.error);
    target.setItem(key,JSON.stringify(normalizeTutorialProfile(value)));return {saved:true,error:null};}
  catch(error){return {saved:false,error:`Tutorial preferences are available for this session only: ${error.message}`};}
}
const tutorialRecoveries=new WeakMap();
const tutorialProfileKeys=new Set(['version','level','goals','layout','status','progress']);
function parseStoredTutorial(raw){
 const {model:value,entries}=readLosslessJSONObject(raw),unsupported=()=>{throw new Error('Saved tutorial contains unsupported preferences.');};
 if(new Set(entries.map(entry=>entry.key)).size!==entries.length)unsupported();
 if(!value||typeof value!=='object'||Array.isArray(value)||value.version!==TUTORIAL_VERSION)unsupported();
 if(Object.keys(value).some(key=>!tutorialProfileKeys.has(key)))unsupported();
 for(const [key,allowed]of [['level',TUTORIAL_LEVELS],['layout',['keep','studio','immersive']],['status',['started','completed','skipped']]])if(Object.hasOwn(value,key)&&!allowed.includes(value[key]))unsupported();
 if(Object.hasOwn(value,'goals')&&(!Array.isArray(value.goals)||value.goals.some(id=>!TUTORIAL_GOALS.some(goal=>goal.id===id))))unsupported();
 if(Object.hasOwn(value,'progress')){
  const progress=value.progress,ids=new Set(tutorialSteps({...value,progress:undefined}).map(step=>step.id));
  if(!progress||typeof progress!=='object'||Array.isArray(progress)||Object.keys(progress).some(key=>!['stepId','completedStepIds'].includes(key))||!ids.has(progress.stepId)||!Array.isArray(progress.completedStepIds)||progress.completedStepIds.some(id=>!ids.has(id)))unsupported();
  const entry=entries.find(item=>item.key==='progress'),members=readLosslessJSONObject(raw.slice(entry.start,entry.end)).entries;
  if(new Set(members.map(item=>item.key)).size!==members.length)unsupported();
 }
 return normalizeTutorialProfile(value);
}
export function tutorialRecoveryText(receipt){return tutorialRecoveries.get(receipt)?.raw??null;}
export function replaceTutorialProfile(storage,userId,value,receipt){
 const original=tutorialRecoveries.get(receipt),key=tutorialStorageKey(userId);
 try{
  const target=storage??globalThis.localStorage;
  if(!original||!key||original.target!==target||original.key!==key)return {saved:false,error:'This retained tutorial belongs to another account or storage owner.'};
  if(target.getItem(key)!==original.raw){const latest=readTutorialProfile(target,userId);return {saved:false,error:'Saved tutorial preferences changed. Review the current original before replacing it.',...(latest.recovery?{recovery:latest.recovery}:{})};}
  target.setItem(key,JSON.stringify(normalizeTutorialProfile(value)));tutorialRecoveries.delete(receipt);return {saved:true,error:null};
 }catch(error){return {saved:false,error:`Original tutorial preferences remain retained; replacement failed: ${error.message}`,recovery:receipt};}
}
// Callers must apply these local presentation fields directly, not via document commands.
// No scientific settings, source choices, or submissions are part of this contract.
export function tutorialSetup(value) {
  const profile=normalizeTutorialProfile(value),goals=profile.goals;
  return {layout:profile.layout==='keep'?null:profile.layout,panel:'explore',
    dockOpen:goals.some(id=>['annotate','edit','design'].includes(id)),
    menuOpen:goals.includes('explore')||goals.includes('variants'),
    automationOpen:goals.includes('edit')||goals.includes('design'),
    hintOpen:profile.level==='beginner'};
}
const GOAL_STEPS={
  explore:[['Find a locus','Use Search genome, then choose an assembly-scoped result. Receiving suggestions alone does not navigate.'],['Read the evidence','Open Workspace controls, then Evidence sources and coverage. Check source, units, coverage and freshness; a gap is not a zero measurement.'],['Change scale or recover the view','Use Chromosome or Genome for broad context, Sequence overview for a wider sequence window, and Bases or Helix for closer detail. Reset to head-on view resets the camera pose while keeping locus and zoom. Frame opened DNA returns to the opened working construct and changes framing; it is not the same as resetting the pose.']],
  annotate:[['Choose a target','Use Select DNA in 3D or the sequence dock to select an exact interval. Verify locus and strand.'],['Place a note','Choose Pin between bases, Highlight interval, Anchored text, or Free-form annotation. Review the target and label before deliberate placement. Escape cancels an unsaved placement, not an issued save.'],['Finish or recover a highlight','A ready direct release may save immediately. If navigation is pending at release, the unsaved preview waits: navigation completion alone never saves. Use Save highlight when ready or Cancel highlight before submission. If a submitted save is unconfirmed, it may still complete or be retained locally. Use the existing recovery controls, Retry pending saves, Review rejected saves or Resume syncing as offered; do not place a second copy.'],['Manage saved notes','Open Annotate > Search and manage annotations, or Command palette > Manage annotations. Delete removes the saved note; Include deleted targets and notes reveals Restore or Restore at current selection. Review the target before an explicit restore. Escape does not undo a saved annotation. Camera-attached view sketches have separate Remove freeform annotation controls; do not assume the saved-note list manages all view ink. To inspect a saved annotation without changing camera framing, choose its marker, text label or list record normally. Use the card\'s Focus button, or hold Ctrl while choosing a record, when you deliberately want to frame its source. Counts describe annotations overlapping the current locus, not necessarily objects visible through the camera. Markers and text labels are separate; crowded labels can be collapsed while saved records remain available. Open all locus annotations opens Project annotations, including other loci and annotation types. Missing text labels do not mean saved notes were deleted.']],
  edit:[['Resolve the editing target','While browsing reference, use Open this region for editing to create a working construct. Verify the working/reference label and strand.'],['Edit and inspect','Use the sequence dock or Advanced range editor. Inspect Automatic local context for the named input, transcript and full-draft consequences. Missing CDS context stays unresolved; splice overlap does not predict a spliced product.'],['Check saving and history','Read save state before leaving. If needed, use Retry pending saves or Review rejected saves. Open Version history to compare revisions; layout switches do not consume DNA undo.']],
  variants:[['Import declared variant data','Open File > Import sequence, tracks or project. Review assembly, coordinates, samples and mapping before the explicit import action.'],['Choose the interpretation','Open Tools > Optimization studio. Choose Genetic ancestry classifier for a categorical reference-group prediction from compatible GRCh37 genotypes, or Ancestry estimation to compare likelihoods with a declared reference frequency panel. Reference DNA cannot establish personal ancestry. Classifier confidence and relative likelihood are not ancestry percentages, ethnicity or genealogy.']],
  design:[['Select the design target','Select the exact interval, then open Tools > Automatic local context. Choose the guide or primer layer and its explicit PAM/template parameters when ready.'],['Review candidates','Inspect candidate orientation, target/flanks, completeness and method assumptions. Local guide candidates do not establish genome-wide specificity; primer geometry is not experimental validation. Use Optimization studio for an explicitly started optimization.']],
  proteins:[['Resolve protein identity','Select an annotated transcript and inspect Automatic local context. Verify CDS, strand, genetic code and missing context before using its protein.'],['Inspect structure applicability','Open AlphaFold. Check verified accession and whether available structure context is reference-only, exact, fragmentary or related. Review provider and sequence-transmission choices before any explicit submission.']],
  research:[['Choose a research task','Open Research prototypes. Inspect required fields and identify imported, linked, defaulted and user-supplied inputs. Provide the scientific dataset and assumptions explicitly.'],['Review then run','Check simulation labels, units and provenance. Start only the intended configured analysis. Inspect result applicability and export the recorded run rather than treating an edited input as an executed one.']],
  pretrained:[['Find pretrained chat','Open Tools > Inverse design lab, then Pretrained model playground. No training is required: choose Pretrained chat in Pretrained mode, enter a Pretrained model prompt, and deliberately choose Run pretrained model. The separate Train a model section is not a prerequisite.'],['Review runtime and model limits','Generation runs on the server. First use may download and cache public Hugging Face weights; later runs reuse them. CUDA is used if available, otherwise CPU. One model job runs at a time with a five-minute limit. These small language models are not DNA design validators. Reading this guide or applying tutorial setup does not train, run, download weights or change scientific preferences.']],
};
// Append only: saved tutorial step IDs retain their original meaning.
GOAL_STEPS.variants.push(['Prepare and run deliberately','Choose an imported sample. Use recognized classifier genotypes or Use recognized genotypes and panel prepares the input; it does not run the analysis. Review the input, compatible marker coverage and local computation policy, then deliberately choose Run optimization. Missing calls remain unknown.']);
GOAL_STEPS.edit.push(['Choose a motif model for custom DNA','Open Tools > Automatic local context. For custom sequence, choose a compatible Motif collection or import a versioned collection. Review its source, scope, thresholds and coverage. A match is a prediction, not measured binding. An unavailable collection or coverage is not evidence of zero sites.']);
GOAL_STEPS.annotate.push(
  ['Review an original save','Use the preparation\'s Review original request control, or Edit > Recovery & conflicts. In Recovery & conflicts, find Original save operations. Resume syncing original operations or Retry original operations reuses retained request IDs as offered; it does not create a replacement. Outcome unknown means no unique acknowledgment or recoverable request is currently available, not proof that nothing was saved. Copy the original reference for reconciliation; do not recreate the same annotation to bypass uncertainty.'],
  ['Keep preparation separate from submission','A local preparation is editable input, not confirmation that a save completed. Discard prepared input or unrecognized local preparation removes only that local preparation; issued requests are not cancelled and may still complete. Copy unrecognized preparation before deliberate discard. A genuinely new target or recipe is a new intent, not a retry of the original request. Read the local storage status: session-only preparation may not survive reload.'],
  ['Review the original target','Viewport notes and strokes are view-bound ink, not genomic intervals. Check their original assembly, chromosome, view, center and span caption. Save for original viewport or Save original stroke keeps that original view; it does not relocate ink to the current view. Locus sketches and highlighted DNA instead use working-sequence coordinates and strand. After the target changes, review retained point text before deliberately choosing Use these points at the current target.']
);
export function tutorialSteps(value) {
  const profile=normalizeTutorialProfile(value);
  const steps=[];
  if(profile.level==='beginner')steps.push({id:'orientation',title:'Start with the 3D workspace',body:'Outside active annotation placement, drag empty space to rotate; drag visible DNA to select bases, including while Select DNA in 3D is active. A captured DNA selection can continue beyond the visible molecule. Scroll to zoom. Use the Studio / Immersive buttons in the top bar to change presentation. You can also use View > Studio layout / Immersive layout, or Command palette > Switch to Studio / Switch to Immersive. Workspace controls opens sources; Toggle sequence dock opens the conventional sequence surface. All advanced tools remain available.'});
  for(const goal of profile.goals)GOAL_STEPS[goal].forEach(([title,body],index)=>{const id=`${goal}-${index}`,guidance=selectTutorialGuidance(id,profile.level);steps.push({id,goal,title,body,...(guidance?{guidance}:{})});});
  if(profile.level!=='beginner')steps.push({id:'continuity',title:profile.level==='advanced'?'Verify scope and reproducibility':'Keep context while you work',body:'Both layouts share one working construct, selection and history. Inspect source revisions, result freshness and coverage beside each task. Layout changes are presentation actions; proposals require deliberate application.'});
  return steps;
}
export function mayOfferTutorial({existingUser=true,profile=null,inputActive=false,gestureActive=false,composing=false,dialogOpen=false}={}) {
  return !existingUser&&!profile&&!inputActive&&!gestureActive&&!composing&&!dialogOpen;
}
