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
];
export function normalizeTutorialProfile(value={}) {
  return {version:TUTORIAL_VERSION,level:TUTORIAL_LEVELS.includes(value?.level)?value.level:'beginner',
    goals:[...new Set((Array.isArray(value?.goals)?value.goals:[]).filter(id=>TUTORIAL_GOALS.some(goal=>goal.id===id)))],
    layout:['studio','immersive'].includes(value?.layout)?value.layout:'keep',
    status:['started','completed','skipped'].includes(value?.status)?value.status:'started'};
}
export function tutorialStorageKey(userId) {
  if(typeof userId!=='string'||!userId.trim())return null;
  return `biolens:tutorial:v${TUTORIAL_VERSION}:${encodeURIComponent(userId)}`;
}
export function readTutorialProfile(storage,userId) {
  const key=tutorialStorageKey(userId);
  if(!key)return {profile:null,error:null};
  try {const raw=(storage??globalThis.localStorage).getItem(key);if(raw===null)return {profile:null,error:null};const value=JSON.parse(raw);if(value?.version!==TUTORIAL_VERSION)throw new Error('Saved tutorial uses an unsupported version.');return {profile:normalizeTutorialProfile(value),error:null};}
  catch(error){return {profile:null,error:`Tutorial preferences could not be restored: ${error.message}`};}
}
export function saveTutorialProfile(storage,userId,value) {
  const key=tutorialStorageKey(userId);
  if(!key)return {saved:false,error:'Sign in to remember this tutorial on this device.'};
  try {(storage??globalThis.localStorage).setItem(key,JSON.stringify(normalizeTutorialProfile(value)));return {saved:true,error:null};}
  catch(error){return {saved:false,error:`Tutorial preferences are available for this session only: ${error.message}`};}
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
  explore:[['Find a locus','Use Search genome, then choose an assembly-scoped result. Receiving suggestions alone does not navigate.'],['Read the evidence','Open Workspace controls, then Evidence sources and coverage. Check source, units, coverage and freshness; a gap is not a zero measurement.']],
  annotate:[['Choose a target','Use Select DNA in 3D or the sequence dock to select an exact interval. Verify locus and strand.'],['Place a note','Choose Pin between bases, Highlight interval, Anchored text, or Free-form annotation. Review the target and label before deliberate placement; Escape cancels a placement.']],
  edit:[['Resolve the editing target','While browsing reference, use Open this region for editing to create a working construct. Verify the working/reference label and strand.'],['Edit and inspect','Use the sequence dock or Advanced range editor. Inspect Automatic local context for the named input, transcript and full-draft consequences. Missing CDS context stays unresolved; splice overlap does not predict a spliced product.'],['Check saving and history','Read save state before leaving. If needed, use Retry pending saves or Review rejected saves. Open Version history to compare revisions; layout switches do not consume DNA undo.']],
  variants:[['Import declared variant data','Open File > Import sequence, tracks or project. Review assembly, coordinates, samples and mapping before the explicit import action.'],['Choose the interpretation','Open Optimization studio for ancestry tools. Choose the imported genotype sample and a compatible declared reference panel or classifier; reference DNA cannot establish personal ancestry. Confidence is not ancestry percentages, ethnicity or genealogy.']],
  design:[['Select the design target','Select the exact interval, then open Tools > Automatic local context. Choose the guide or primer layer and its explicit PAM/template parameters when ready.'],['Review candidates','Inspect candidate orientation, target/flanks, completeness and method assumptions. Local guide candidates do not establish genome-wide specificity; primer geometry is not experimental validation. Use Optimization studio for an explicitly started optimization.']],
  proteins:[['Resolve protein identity','Select an annotated transcript and inspect Automatic local context. Verify CDS, strand, genetic code and missing context before using its protein.'],['Inspect structure applicability','Open AlphaFold. Check verified accession and whether available structure context is reference-only, exact, fragmentary or related. Review provider and sequence-transmission choices before any explicit submission.']],
  research:[['Choose a research task','Open Research prototypes. Inspect required fields and identify imported, linked, defaulted and user-supplied inputs. Provide the scientific dataset and assumptions explicitly.'],['Review then run','Check simulation labels, units and provenance. Start only the intended configured analysis. Inspect result applicability and export the recorded run rather than treating an edited input as an executed one.']],
};
export function tutorialSteps(value) {
  const profile=normalizeTutorialProfile(value);
  const steps=[];
  if(profile.level==='beginner')steps.push({id:'orientation',title:'Start with the 3D workspace',body:'Choose Orbit molecule before dragging empty space to rotate. Scroll to zoom, and use the labeled Studio / Immersive switch to change presentation. Workspace controls opens sources; Toggle sequence dock opens the conventional sequence surface. All advanced tools remain available.'});
  for(const goal of profile.goals)GOAL_STEPS[goal].forEach(([title,body],index)=>steps.push({id:`${goal}-${index}`,goal,title,body}));
  if(profile.level!=='beginner')steps.push({id:'continuity',title:profile.level==='advanced'?'Verify scope and reproducibility':'Keep context while you work',body:'Both layouts share one working construct, selection and history. Inspect source revisions, result freshness and coverage beside each task. Layout changes are presentation actions; proposals require deliberate application.'});
  return steps;
}
export function mayOfferTutorial({existingUser=true,profile=null,inputActive=false,gestureActive=false,composing=false,dialogOpen=false}={}) {
  return !existingUser&&!profile&&!inputActive&&!gestureActive&&!composing&&!dialogOpen;
}
